import {
  type ArchetypeEstimator,
  type MetagameCatalogue,
  MetagameClassifier,
  type SideboardGuide,
} from '@taplens/shared';
import { formatDisplayName } from '@taplens/shared/formats';
import { Overlay, type OverlayPosition, parseOverlayPosition } from '@taplens/ui';
import { useEffect, useMemo, useState } from 'react';
import { type LanguagePreference, useLocale } from '../../lib/i18n';
import { estimateScope, toOverlayViewModel, toSpectatorViewModel } from '../../lib/overlay/view-model';
import { type ThemePort, useThemePreference } from '../../lib/theme';
import type {
  GameStore,
  LibraryStore,
  PendingConfirmation,
  SpectatorStore,
  Store,
} from '../../lib/tracking/endstep-tracking';

/** Until the catalogue arrives (one local message at page load), nothing is estimated. */
const NO_ESTIMATES: ArchetypeEstimator = { estimate: () => [] };

/** Port for the metagame catalogue (background message in production: no network call). */
export interface CataloguePort {
  load(): Promise<MetagameCatalogue>;
}

/** Port for the active deck's guide against an archetype (background message in production). */
export interface GuidePort {
  active(opponentArchetypeId: string): Promise<SideboardGuide | null>;
}

/**
 * Archetypes of the catalogue (one format, or all). Local on purpose: the shared helper sits next to
 * the catalogue's Zod schema, which the content script must not carry (in-game bundle budget).
 */
const archetypesOf = (catalogue: MetagameCatalogue, format?: string) =>
  Object.entries(catalogue.formats).flatMap(([f, list]) =>
    format === undefined || f === format ? (list ?? []).map(({ id, name }) => ({ id, name, format: f })) : [],
  );

/** A guide is looked up only for a confident estimate (avoids flashing the wrong plan). */
const GUIDE_CONFIDENCE = 0.5;

/** Port for the active deck's name and size (background message in production). */
export interface DeckInfoPort {
  active(): Promise<{ name: string; size: number } | null>;
  /** Calls back when the player picks another deck; returns an unsubscribe function. */
  onChange?(callback: () => void): () => void;
}

/** Port for the persisted overlay position (chrome.storage in production). Values are untrusted. */
export interface PositionPreference {
  getValue(): Promise<unknown>;
  setValue(value: OverlayPosition | null): Promise<void>;
  watch(callback: (value: unknown) => void): () => void;
}

/** Port for the persisted collapsed preference (chrome.storage in production, fakes in tests). */
export interface CollapsedPreference {
  getValue(): Promise<boolean>;
  setValue(value: boolean): Promise<void>;
  watch(callback: (value: boolean) => void): () => void;
}

export const OverlayApp = ({
  game,
  library,
  spectator,
  guides,
  catalogue,
  confirmation,
  preference,
  position,
  deck,
  language,
  languages,
  theme: themePort,
}: {
  /** The game in progress, from the endstep.cc adapter (null between games). */
  game: GameStore;
  /** The viewer's library for exact draw odds (ADR-0016); optional: without it, no odds. */
  library?: LibraryStore;
  /** The game being watched in spectator mode (never recorded); optional. */
  spectator?: SpectatorStore;
  /** Sideboard guides (Step 4); optional so the overlay works without a deck or guides. */
  guides?: GuidePort;
  /** Metagame catalogue for archetype estimates (ADR-0019); optional: without it, no estimates. */
  catalogue?: CataloguePort;
  /** Post-match archetype question (Step 5); optional. */
  confirmation?: {
    readonly store: Store<PendingConfirmation | null>;
    confirm(archetypeId: string): void;
    dismiss(): void;
  };
  preference: CollapsedPreference;
  /** Where the player dragged the overlay; optional: without it, the default corner, not persisted. */
  position?: PositionPreference;
  /** Active deck name and size for the left column; optional. */
  deck?: DeckInfoPort;
  /** Shared UI-language preference: changing it in the popup re-renders the overlay instantly. */
  language: LanguagePreference;
  /** Browser languages in priority order (used while the preference is "auto"). */
  languages: readonly string[];
  /** Shared colour theme: switching it in the dashboard repaints the overlay live; default dark. */
  theme?: ThemePort;
}) => {
  const { locale } = useLocale(language, languages);
  const { theme } = useThemePreference(themePort);
  const [current, setCurrent] = useState(game.current);
  const [collapsed, setCollapsed] = useState<boolean | undefined>(undefined);

  useEffect(() => game.subscribe(setCurrent), [game]);
  const [spectated, setSpectated] = useState(spectator?.current ?? null);
  useEffect(() => spectator?.subscribe(setSpectated), [spectator]);
  const [estimator, setEstimator] = useState<ArchetypeEstimator>(NO_ESTIMATES);
  const [loadedCatalogue, setLoadedCatalogue] = useState<MetagameCatalogue | null>(null);
  useEffect(() => {
    if (!catalogue) return;
    let live = true;
    Promise.resolve()
      .then(() => catalogue.load())
      .then((loaded) => {
        if (!live) return;
        setEstimator(new MetagameClassifier(loaded));
        setLoadedCatalogue(loaded);
      })
      .catch(() => undefined); // no catalogue: the overlay still tracks, without estimates
    return () => {
      live = false;
    };
  }, [catalogue]);
  const [libraryView, setLibraryView] = useState(library?.current);
  useEffect(() => library?.subscribe(setLibraryView), [library]);

  // Position: read before the first paint (no jump), then follow other tabs. Unreadable ⇒ default corner.
  const [stored, setStored] = useState<OverlayPosition | null | undefined>(position ? undefined : null);
  useEffect(() => {
    if (!position) return;
    Promise.resolve()
      .then(() => position.getValue())
      .then((value) => setStored(parseOverlayPosition(value)))
      .catch(() => setStored(null));
    try {
      return position.watch((value) => setStored(parseOverlayPosition(value)));
    } catch {
      return undefined;
    }
  }, [position]);

  // Active deck for the left column; refreshed when the player switches decks or a new game starts.
  const [deckInfo, setDeckInfo] = useState<{ name: string; size: number } | null>(null);
  const gameNumber = current?.gameNumber;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new game is a reason to read the deck again.
  useEffect(() => {
    if (!deck) return;
    let live = true;
    const read = () =>
      Promise.resolve()
        .then(() => deck.active())
        .then((info) => {
          if (live) setDeckInfo(info);
        })
        .catch(() => {
          if (live) setDeckInfo(null); // never a guess: no name rather than a stale one
        });
    void read();
    let stop: (() => void) | undefined;
    try {
      stop = deck.onChange?.(() => void read());
    } catch {
      stop = undefined;
    }
    return () => {
      live = false;
      stop?.();
    };
  }, [deck, gameNumber]);

  // The player's archetype correction lives for one match: cleared when the next one starts.
  const [override, setOverride] = useState<string | null>(null);
  const inMatch = current !== null;
  useEffect(() => {
    if (inMatch) return;
    return () => setOverride(null); // leaving idle = a new match began
  }, [inMatch]);

  useEffect(() => {
    // Storage unavailable (quota, extension context invalidated…) ⇒ fall back to expanded, in memory.
    preference
      .getValue()
      .then(setCollapsed)
      .catch(() => setCollapsed(false));
    try {
      return preference.watch((value) => setCollapsed(value));
    } catch {
      return undefined;
    }
  }, [preference]);

  const wantsPlan = current !== null && (current.phase === 'between' || current.gameNumber >= 2);
  const top = useMemo(
    () => (current ? estimator.estimate(current.opponentCards, 1, estimateScope(current))[0] : undefined),
    [current, estimator],
  );
  const scope = current ? estimateScope(current) : {};
  const scopeFormat = scope.format;
  const options = useMemo(
    () =>
      loadedCatalogue
        ? archetypesOf(loadedCatalogue, scopeFormat)
            .map(({ id, name, format }) => ({
              id,
              name: scopeFormat ? name : `${name} · ${formatDisplayName(format)}`,
            }))
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [loadedCatalogue, scopeFormat],
  );
  const chosen = useMemo(() => {
    if (!override || !loadedCatalogue) return null;
    const found = archetypesOf(loadedCatalogue).find((a) => a.id === override);
    return found ? { id: found.id, name: found.name } : null;
  }, [override, loadedCatalogue]);
  // The player's choice wins; otherwise only a confident estimate (avoids flashing the wrong plan).
  const archetypeId =
    wantsPlan && (chosen?.id ?? (top && top.confidence >= GUIDE_CONFIDENCE ? top.archetypeId : null));
  const [guide, setGuide] = useState<{ archetypeName: string; guide: SideboardGuide } | null>(null);
  const archetypeName = chosen?.name ?? top?.name ?? '';

  useEffect(() => {
    setGuide(null);
    if (!archetypeId || !guides) return;
    let live = true;
    Promise.resolve()
      .then(() => guides.active(archetypeId))
      .then((found) => {
        if (live && found) setGuide({ archetypeName, guide: found });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [archetypeId, archetypeName, guides]);

  const [pending, setPending] = useState<PendingConfirmation | null>(confirmation?.store.current ?? null);
  useEffect(() => confirmation?.store.subscribe(setPending), [confirmation]);

  const model = useMemo(() => {
    if (spectated) return toSpectatorViewModel(spectated);
    const base = toOverlayViewModel(current, estimator, libraryView, guide, {
      deck: deckInfo,
      override: chosen,
      options,
    });
    if (current || !pending) return base;
    const estimates = estimator
      .estimate(pending.opponentCards, 3)
      .map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence }));
    // What the player set during the match comes first: one tap confirms it.
    const choices = chosen
      ? [
          estimates.find((e) => e.id === chosen.id) ?? chosen,
          ...estimates.filter((e) => e.id !== chosen.id),
        ].slice(0, 3)
      : estimates;
    return choices.length > 0 ? { ...base, confirm: { options: choices } } : base;
  }, [spectated, current, estimator, guide, libraryView, pending, deckInfo, chosen, options]);

  // Avoid a flash of the expanded panel before the persisted preference is read.
  if (collapsed === undefined || stored === undefined) return null;

  // `display: contents`: the wrapper only scopes the theme variables, it adds no box to the layout.
  return (
    <div data-theme={theme} className="contents">
      <Overlay
        model={model}
        locale={locale}
        onConfirmArchetype={(id) => confirmation?.confirm(id)}
        onDismissConfirm={() => confirmation?.dismiss()}
        onOverrideArchetype={setOverride}
        position={stored}
        onPositionChange={(next) => {
          setStored(next);
          position?.setValue(next).catch(() => undefined);
        }}
        collapsed={collapsed}
        onCollapsedChange={(next) => {
          setCollapsed(next);
          preference.setValue(next).catch(() => undefined);
        }}
      />
    </div>
  );
};
