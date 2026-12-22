import {
  type ArchetypeEstimator,
  type EstimateOptions,
  type FormatName,
  type LandTypes,
  landLookup,
  liveScope,
  type MetagameCatalogue,
  MetagameClassifier,
} from '@taplens/shared';
import { formatDisplayName } from '@taplens/shared/formats';
import { commanderDeckName, isCustomArchetype } from '@taplens/shared/other-archetype';
import {
  Overlay,
  type OverlayPosition,
  type OverlaySize,
  parseOverlayPosition,
  parseOverlaySize,
} from '@taplens/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SideboardSuggestion } from '../../lib/decks/client-deck-service';
import { type LanguagePreference, useLocale } from '../../lib/i18n';
import {
  estimateScope,
  type RivalryView,
  toOverlayViewModel,
  toSpectatorViewModel,
} from '../../lib/overlay/view-model';
import { watchSafely } from '../../lib/safe-watch';
import { type ThemePort, useThemePreference } from '../../lib/theme';
import type {
  GameStore,
  LibraryStore,
  OwnDeckStore,
  PendingConfirmation,
  SpectatorStore,
  Store,
} from '../../lib/tracking/endstep-tracking';

/** Until the catalogue arrives (one local message at page load), nothing is estimated. */
const NO_ESTIMATES: ArchetypeEstimator = { estimate: () => [] };
const IDLE = { status: 'idle', opponentCards: [], archetypes: [] } as const;

/** Port for the metagame catalogue (background message in production: no network call). */
export interface CataloguePort {
  load(): Promise<MetagameCatalogue>;
}

/** Port for the sideboard plan of a matchup: guide + learnt swaps (background message in production). */
export interface SideboardPort {
  suggest(input: { deckId: string | null; opponentArchetypeId: string }): Promise<SideboardSuggestion>;
  /**
   * The player just confirmed their sideboarding for the next game (ADR-0037): remembered at once for
   * the matchup, so the dashboard and the PDF have it before the match is over.
   */
  observe?(input: {
    matchId: string;
    deckId: string;
    format: string;
    opponentArchetypeId: string;
    game: number;
    in: Array<{ name: string; count: number }>;
    out: Array<{ name: string; count: number }>;
  }): Promise<void>;
}

/** A deck name the player gave an unlisted opponent (ADR-0045). */
interface NamedArchetype {
  readonly id: string;
  readonly name: string;
  readonly format: string;
}

/** Port for the player's own deck names (background messages in production; device only). */
export interface CustomArchetypePort {
  list(): Promise<readonly NamedArchetype[]>;
  /**
   * The archetype the name stands for (a listed one, or a new custom one) in the format of the match
   * `matchId` as saved, else `format`; null = not saved.
   */
  add(name: string, format: string, matchId?: string): Promise<NamedArchetype | null>;
}

/**
 * Archetypes of the catalogue in a scope (one format, several, or all), then the player's own names
 * of those formats. Local on purpose: the shared helper sits next to the catalogue's Zod schema,
 * which the content script must not carry (in-game bundle budget).
 */
const archetypesOf = (
  catalogue: MetagameCatalogue,
  scope: EstimateOptions = {},
  custom: readonly NamedArchetype[] = [],
) => {
  const formats: readonly string[] | null = scope.format
    ? [scope.format]
    : scope.formats && scope.formats.length > 0
      ? scope.formats
      : null;
  return [
    ...Object.entries(catalogue.formats).flatMap(([format, list]) =>
      (list ?? []).map(({ id, name }) => ({ id, name, format })),
    ),
    ...custom,
  ].filter((a) => formats === null || formats.includes(a.format));
};

/** The archetypes a player can pick in a scope, by name; the format is named when there are several. */
const pickList = (catalogue: MetagameCatalogue, scope: EstimateOptions, custom: readonly NamedArchetype[]) =>
  archetypesOf(catalogue, scope, custom)
    .map(({ id, name, format }) => ({
      id,
      name: scope.format ? name : `${name} · ${formatDisplayName(format)}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

/**
 * Runs one domain step of the overlay; if it throws (an odd game state, unexpected data), the overlay
 * keeps going without that step instead of falling back to the inert icon, and the error is reported.
 */
const safely = <T,>(run: () => T, fallback: T, report?: (error: unknown) => void): T => {
  try {
    return run();
  } catch (error) {
    report?.(error);
    return fallback;
  }
};

/** A plan is looked up only for a confident estimate (avoids flashing the wrong plan). */
const GUIDE_CONFIDENCE = 0.5;
/** How long "Saved: …" stays after the post-match answer, before the overlay folds back (ADR-0035). */
export const SAVED_NOTICE_MS = 1300;

/** Port for a persisted overlay geometry value (chrome.storage in production). Values are untrusted. */
export interface StoredPreference<T> {
  getValue(): Promise<unknown>;
  setValue(value: T | null): Promise<void>;
  watch(callback: (value: unknown) => void): () => void;
}
/** Where the player dragged the overlay. */
export type PositionPreference = StoredPreference<OverlayPosition>;
/** The size the player gave the expanded overlay. */
export type SizePreference = StoredPreference<OverlaySize>;

/**
 * A stored geometry value: read before the first paint (`undefined` until then, so nothing jumps),
 * then followed across tabs; unreadable or invalid ⇒ `null` (the default). Without a port: `null`.
 */
const useStored = <T,>(port: StoredPreference<T> | undefined, parse: (value: unknown) => T | null) => {
  const [value, setValue] = useState<T | null | undefined>(port ? undefined : null);
  useEffect(() => {
    if (!port) return;
    Promise.resolve()
      .then(() => port.getValue())
      .then((stored) => setValue(parse(stored)))
      .catch(() => setValue(null));
    return watchSafely(port, (stored) => setValue(parse(stored)));
  }, [port, parse]);
  const save = (next: T | null) => {
    setValue(next);
    port?.setValue(next).catch(() => undefined);
  };
  return [value, save] as const;
};

/** Port for the persisted collapsed preference (chrome.storage in production, fakes in tests). */
export interface CollapsedPreference {
  getValue(): Promise<boolean>;
  setValue(value: boolean): Promise<void>;
  watch(callback: (value: boolean) => void): () => void;
}

export const OverlayApp = ({
  game,
  library,
  lands,
  rivalry,
  spectator,
  sideboard,
  catalogue,
  customArchetypes,
  confirmation,
  preference,
  position,
  size,
  onOpenDashboard,
  deck,
  language,
  languages,
  theme: themePort,
  onError,
}: {
  /** The game in progress, from the endstep.cc adapter (null between games). */
  game: GameStore;
  /** The viewer's library for exact draw odds (ADR-0016); optional: without it, no odds. */
  library?: LibraryStore;
  /** Which of the viewer's cards are lands (ADR-0062); optional: without it, no land odds. */
  lands?: Store<LandTypes>;
  /** The record against this opponent (ADR-0063); optional. */
  rivalry?: Store<RivalryView | null>;
  /** The game being watched in spectator mode (never recorded); optional. */
  spectator?: SpectatorStore;
  /** Sideboard plans between games (guide + learnt swaps); optional. */
  sideboard?: SideboardPort;
  /** Metagame catalogue for archetype estimates (ADR-0019); optional: without it, no estimates. */
  catalogue?: CataloguePort;
  /** The player's own deck names (ADR-0045); optional: without it, none offered nor asked. */
  customArchetypes?: CustomArchetypePort;
  /** Post-match archetype question (Step 5); optional. */
  confirmation?: {
    readonly store: Store<PendingConfirmation | null>;
    /** Saves the answer; false (resolved) = not saved, so no "Saved" notice stays on screen. */
    confirm(archetypeId: string): Promise<boolean> | undefined;
    dismiss(): void;
    /** The archetype the player set during the match, kept with the match (ADR-0030); optional. */
    choose?(archetypeId: string | null): void;
  };
  preference: CollapsedPreference;
  /** Where the player dragged the overlay; optional: without it, the default corner, not persisted. */
  position?: PositionPreference;
  /** The size the player gave the panel; optional: without it, the default size, not persisted. */
  size?: SizePreference;
  /** Opens the dashboard (header logo); optional: without it, the logo only moves the overlay. */
  onOpenDashboard?: () => void;
  /** The player's deck for the left column (client list, popup pick or recognised); optional. */
  deck?: OwnDeckStore;
  /** Shared UI-language preference: changing it in the popup re-renders the overlay instantly. */
  language: LanguagePreference;
  /** Browser languages in priority order (used while the preference is "auto"). */
  languages: readonly string[];
  /** Shared colour theme: switching it in the dashboard repaints the overlay live; default dark. */
  theme?: ThemePort;
  /** A domain step failed and was skipped (diagnostic log in production). Must not throw. */
  onError?: (step: string, error: unknown) => void;
}) => {
  // Stable across renders (the latest reporter is read at call time): memoised steps depend on it.
  const reporter = useRef(onError);
  reporter.current = onError;
  const fail = useCallback(
    (step: string) => (error: unknown) => {
      try {
        reporter.current?.(step, error);
      } catch {
        // Reporting is best-effort.
      }
    },
    [],
  );
  const { locale } = useLocale(language, languages);
  const { theme } = useThemePreference(themePort);
  const [current, setCurrent] = useState(game.current);
  const [collapsed, setCollapsed] = useState<boolean | undefined>(undefined);

  useEffect(() => game.subscribe(setCurrent), [game]);
  const [spectated, setSpectated] = useState(spectator?.current ?? null);
  useEffect(() => spectator?.subscribe(setSpectated), [spectator]);
  const [estimator, setEstimator] = useState<ArchetypeEstimator>(NO_ESTIMATES);
  const [classifier, setClassifier] = useState<MetagameClassifier | null>(null);
  const [loadedCatalogue, setLoadedCatalogue] = useState<MetagameCatalogue | null>(null);
  // Asked again at each game and between games (ADR-0048): live formats read since the page opened
  // reach the next one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new game asks again.
  useEffect(() => {
    if (!catalogue) return;
    let live = true;
    Promise.resolve()
      .then(() => catalogue.load())
      .then((loaded) => {
        if (!live) return;
        const built = new MetagameClassifier(loaded);
        setEstimator(built);
        setClassifier(built);
        setLoadedCatalogue(loaded);
      })
      .catch(() => undefined); // no catalogue: the overlay still tracks, without estimates
    return () => {
      live = false;
    };
  }, [catalogue, current?.matchId, current?.gameNumber, current?.phase]);
  // The player's own deck names, read again at each match (one may have been added in another tab).
  const [custom, setCustom] = useState<readonly NamedArchetype[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a match starting or ending asks again.
  useEffect(() => {
    if (!customArchetypes) return;
    let live = true;
    Promise.resolve()
      .then(() => customArchetypes.list())
      .then((list) => live && setCustom(list))
      .catch(() => undefined); // unreadable: only the catalogue is offered
    return () => {
      live = false;
    };
  }, [customArchetypes, current !== null]);
  const [libraryView, setLibraryView] = useState(library?.current);
  useEffect(() => library?.subscribe(setLibraryView), [library]);
  const [landTypes, setLandTypes] = useState(lands?.current);
  useEffect(() => lands?.subscribe(setLandTypes), [lands]);
  const isLand = useMemo(() => (landTypes ? landLookup(landTypes) : undefined), [landTypes]);
  const [met, setMet] = useState(rivalry?.current ?? null);
  useEffect(() => rivalry?.subscribe(setMet), [rivalry]);

  const [stored, savePosition] = useStored(position, parseOverlayPosition);
  const [storedSize, saveSize] = useStored(size, parseOverlaySize);

  const [deckState, setDeckState] = useState(deck?.current ?? null);
  useEffect(() => deck?.subscribe(setDeckState), [deck]);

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
    return watchSafely(preference, (value) => setCollapsed(value));
  }, [preference]);

  const wantsPlan = current !== null && (current.phase === 'between' || current.gameNumber >= 2);
  // Live format scope (ADR-0025): once established, only that format's archetypes are ever scored.
  const scope = useMemo<EstimateOptions>(() => {
    if (!current) return {};
    const fallback = estimateScope(current);
    if (!loadedCatalogue) return fallback;
    const commanders = current.opponentCommanders;
    return safely(
      () => ({
        ...liveScope(
          {
            matchFormat: current.format ?? null,
            deckFormat: (deckState?.format ?? null) as FormatName | null,
            cards: [...current.opponentCards, ...current.ownCards.map((c) => c.name)],
          },
          loadedCatalogue.legality,
          classifier,
        ).options,
        ...(commanders ? { commanders } : {}),
      }),
      fallback,
      fail('scope'),
    );
  }, [current, loadedCatalogue, classifier, deckState?.format, fail]);
  const top = useMemo(
    () =>
      current
        ? safely(() => estimator.estimate(current.opponentCards, 1, scope)[0], undefined, fail('estimate'))
        : undefined,
    [current, estimator, scope, fail],
  );
  const scopeKey = JSON.stringify(scope);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scopeKey stands for the scope's content.
  const options = useMemo(
    () => (loadedCatalogue ? pickList(loadedCatalogue, scope, custom) : []),
    [loadedCatalogue, scopeKey, custom],
  );
  const chosen = useMemo(() => {
    if (!override || !loadedCatalogue) return null;
    const found = archetypesOf(loadedCatalogue, {}, custom).find((a) => a.id === override);
    return found ? { id: found.id, name: found.name } : null;
  }, [override, loadedCatalogue, custom]);
  // The player's choice wins; otherwise only a confident estimate (avoids flashing the wrong plan).
  const archetypeId =
    wantsPlan && (chosen?.id ?? (top && top.confidence >= GUIDE_CONFIDENCE ? top.archetypeId : null));
  const [plan, setPlan] = useState<({ archetype: string } & SideboardSuggestion) | null>(null);
  const archetypeName = chosen?.name ?? top?.name ?? '';
  const deckId = deckState?.deckId ?? null;

  // A plan edited in the dashboard shows up when the player comes back to the game tab (ADR-0036).
  const [planAsk, setPlanAsk] = useState(0);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setPlanAsk((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: clears the plan only when the matchup changes.
  useEffect(() => setPlan(null), [archetypeId, deckId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `planAsk` asks again for the same matchup.
  useEffect(() => {
    if (!archetypeId || !sideboard) return;
    let live = true;
    Promise.resolve()
      .then(() => sideboard.suggest({ deckId, opponentArchetypeId: archetypeId }))
      .then((found) => {
        // Kept even without a guide or past swaps: between games the panel says so (ADR-0032).
        if (live) setPlan({ archetype: archetypeName, ...found });
      })
      .catch(() => undefined); // plans unreadable: no panel rather than a false "no plan yet"
    return () => {
      live = false;
    };
  }, [archetypeId, archetypeName, sideboard, deckId, planAsk]);

  // This match's sideboarding, reported once per choice for its matchup (ADR-0037).
  const observed = useRef('');
  useEffect(() => {
    const swaps = current?.swaps;
    const format = current?.format;
    if (!current || !swaps || swaps.game < 2 || !archetypeId || !deckId || !sideboard?.observe) return;
    if (!format || format === 'other' || swaps.in.length + swaps.out.length === 0) return;
    const key = JSON.stringify([current.matchId, swaps, archetypeId, deckId]);
    if (observed.current === key) return;
    observed.current = key;
    const entries = (list: readonly { name: string; count: number }[]) =>
      list.map(({ name, count }) => ({ name, count }));
    Promise.resolve()
      .then(() =>
        sideboard.observe?.({
          matchId: current.matchId,
          deckId,
          format,
          opponentArchetypeId: archetypeId,
          game: swaps.game,
          in: entries(swaps.in),
          out: entries(swaps.out),
        }),
      )
      .catch(() => undefined); // best effort: the saved match keeps the choice anyway
  }, [current, archetypeId, deckId, sideboard]);

  const [pending, setPending] = useState<PendingConfirmation | null>(confirmation?.store.current ?? null);
  useEffect(() => confirmation?.store.subscribe(setPending), [confirmation]);
  // The post-match answer just saved: shown briefly in place of the question (ADR-0035).
  const [saved, setSaved] = useState<{ matchId: string; id: string; name: string } | null>(null);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), SAVED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const model = useMemo(() => {
    if (spectated) return safely(() => toSpectatorViewModel(spectated), IDLE, fail('spectator'));
    const base = safely(
      () =>
        toOverlayViewModel(current, estimator, libraryView, {
          deck: deckState,
          scope,
          override: chosen,
          options,
          sideboard: plan,
          ...(isLand ? { isLand } : {}),
          headToHead: met,
        }),
      // Without the extras (estimates, odds, plan): the game itself is still shown.
      safely(() => toOverlayViewModel(current, NO_ESTIMATES), IDLE),
      fail('view-model'),
    );
    if (current) {
      // Between games without an archetype to look a plan up for: say how to get one (ADR-0040).
      const unsure =
        current.phase === 'between' && !archetypeId && sideboard !== undefined && options.length > 0;
      return unsure && !base.sideboard ? { ...base, pickArchetype: true } : base;
    }
    if (!pending) return saved ? { ...base, confirmed: { id: saved.id, name: saved.name } } : base;
    // Ranked within the match format, as the default saved with the match (ADR-0033).
    const within = pending.format ? { format: pending.format } : {};
    const ranked = pending.commanders ? { ...within, commanders: pending.commanders } : within;
    const estimates = safely(
      () => estimator.estimate(pending.opponentCards, 3, ranked),
      [],
      fail('confirm'),
    ).map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence }));
    // What the player set during the match comes first: one tap confirms it.
    const choices = chosen
      ? [
          estimates.find((e) => e.id === chosen.id) ?? chosen,
          ...estimates.filter((e) => e.id !== chosen.id),
        ].slice(0, 3)
      : estimates;
    // The rest of the format for a picker: the question is asked even when nothing was recognised.
    const offered = new Set(choices.map((c) => c.id));
    const more = loadedCatalogue
      ? pickList(loadedCatalogue, within, custom).filter((a) => !offered.has(a.id))
      : [];
    if (choices.length === 0 && more.length === 0) return base; // no catalogue: nothing to ask
    // A commander no listed deck has: its name is the obvious one to give the deck (ADR-0046).
    const suggestedName =
      estimates.length === 0 && pending.commanders ? commanderDeckName(pending.commanders) : '';
    return {
      ...base,
      confirm: {
        options: choices,
        ...(more.length > 0 ? { more } : {}),
        ...(suggestedName ? { suggestedName } : {}),
      },
    };
  }, [
    spectated,
    current,
    archetypeId,
    sideboard,
    loadedCatalogue,
    estimator,
    plan,
    libraryView,
    pending,
    saved,
    deckState,
    scope,
    chosen,
    options,
    custom,
    fail,
    isLand,
    met,
  ]);

  // The match is over and its question is on screen: a collapsed overlay opens to ask it, without
  // touching the saved preference, and folds back once it is answered, skipped or expired — unless the
  // player toggled it meanwhile (their choice then stays). ADR-0033.
  // The "Saved" notice keeps it open a moment longer: the player sees their answer was recorded.
  const asking = model.confirm
    ? (pending?.matchId ?? null)
    : model.confirmed
      ? (saved?.matchId ?? null)
      : null;
  // Between games — sideboarding — the overlay opens the same way, plan or not (a saved guide, the
  // swaps of last time, an empty plan that tracks this match's swaps, or how to get one), and folds
  // back when the next game starts (ADR-0037, ADR-0040).
  const sideboarding =
    current !== null && current.phase === 'between'
      ? `between:${current.matchId}:${current.gameNumber}`
      : null;
  const opening = asking ?? sideboarding;
  const opened = useRef<{ id: string; restore: boolean } | null>(null);
  useEffect(() => {
    if (opening) {
      if (collapsed === undefined || opened.current?.id === opening) return;
      // From one reason to the next (plan → question), the player's own state is what comes back.
      opened.current = { id: opening, restore: opened.current?.restore ?? collapsed };
      if (collapsed) setCollapsed(false);
    } else if (opened.current) {
      const { restore } = opened.current;
      opened.current = null;
      if (restore) setCollapsed(true);
    }
  }, [opening, collapsed]);

  /**
   * A deck name the player typed (ADR-0045, ADR-0055): the archetype it stands for, a new name added
   * to this format's list here at once (the catalogue's are already there), or null = not saved.
   */
  const nameDeck = (name: string, format: string, matchId?: string) =>
    Promise.resolve()
      .then(() => customArchetypes?.add(name, format, matchId) ?? null)
      .then((named) => {
        if (named && isCustomArchetype(named.id))
          setCustom((list) => [...list.filter((a) => a.id !== named.id), named]);
        return named;
      });

  /** Saves the post-match answer; "Saved" is shown at once and withdrawn if the save failed. */
  const answer = (id: string, name: string) => {
    const saving = pending && { matchId: pending.matchId, id, name };
    if (saving) setSaved(saving);
    Promise.resolve(confirmation?.confirm(id))
      .then((ok) => {
        if (ok === false) setSaved((now) => (now === saving ? null : now));
      })
      .catch(() => setSaved((now) => (now === saving ? null : now)));
  };

  // Avoid a flash of the expanded panel before the persisted preference is read.
  if (collapsed === undefined || stored === undefined || storedSize === undefined) return null;

  // `display: contents`: the wrapper only scopes the theme variables, it adds no box to the layout.
  return (
    <div data-theme={theme} className="contents">
      <Overlay
        model={model}
        locale={locale}
        onConfirmArchetype={(id) =>
          answer(
            id,
            [...(model.confirm?.options ?? []), ...(model.confirm?.more ?? [])].find((o) => o.id === id)
              ?.name ?? '',
          )
        }
        onDismissConfirm={() => confirmation?.dismiss()}
        {...(customArchetypes
          ? {
              onNameArchetype: (name: string) =>
                void nameDeck(name, pending?.format ?? 'other', pending?.matchId)
                  .then((named) => named && answer(named.id, named.name))
                  .catch(fail('name-archetype')),
              // "Other…" in game (ADR-0055): named in the match's format, then set as its archetype,
              // so this match's sideboarding is remembered under that name.
              onNameOverride: (name: string) =>
                void nameDeck(
                  name,
                  (current?.format !== 'other' && current?.format) || scope.format || 'other',
                )
                  .then((named) => {
                    if (!named) return;
                    setOverride(named.id);
                    confirmation?.choose?.(named.id);
                  })
                  .catch(fail('name-override')),
            }
          : {})}
        onOverrideArchetype={(id) => {
          setOverride(id);
          confirmation?.choose?.(id);
        }}
        position={stored}
        onPositionChange={savePosition}
        size={storedSize}
        onSizeChange={saveSize}
        {...(onOpenDashboard ? { onOpenDashboard } : {})}
        collapsed={collapsed}
        onCollapsedChange={(next) => {
          if (opened.current) opened.current = { ...opened.current, restore: false };
          if (next) setSaved(null); // collapsed by hand: the notice has nothing left to wait for
          setCollapsed(next);
          preference.setValue(next).catch(() => undefined);
        }}
      />
    </div>
  );
};
