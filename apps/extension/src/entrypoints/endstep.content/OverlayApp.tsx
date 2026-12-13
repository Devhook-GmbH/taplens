import { SignatureArchetypeEstimator } from '@taplens/shared';
import { Overlay } from '@taplens/ui';
import { useEffect, useMemo, useState } from 'react';
import { seedArchetypes } from '../../lib/archetypes/seed';
import { type LanguagePreference, useLocale } from '../../lib/i18n';
import { toOverlayViewModel } from '../../lib/overlay/view-model';
import type { GameStore } from '../../lib/tracking/endstep-tracking';

const estimator = new SignatureArchetypeEstimator(seedArchetypes);

/** Port for the persisted collapsed preference (chrome.storage in production, fakes in tests). */
export interface CollapsedPreference {
  getValue(): Promise<boolean>;
  setValue(value: boolean): Promise<void>;
  watch(callback: (value: boolean) => void): () => void;
}

export const OverlayApp = ({
  game,
  preference,
  language,
  languages,
}: {
  /** The game in progress, from the endstep.cc adapter (null between games). */
  game: GameStore;
  preference: CollapsedPreference;
  /** Shared UI-language preference: changing it in the popup re-renders the overlay instantly. */
  language: LanguagePreference;
  /** Browser languages in priority order (used while the preference is "auto"). */
  languages: readonly string[];
}) => {
  const { locale } = useLocale(language, languages);
  const [current, setCurrent] = useState(game.current);
  const [collapsed, setCollapsed] = useState<boolean | undefined>(undefined);

  useEffect(() => game.subscribe(setCurrent), [game]);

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

  const model = useMemo(() => toOverlayViewModel(current, estimator), [current]);

  // Avoid a flash of the expanded panel before the persisted preference is read.
  if (collapsed === undefined) return null;

  return (
    <Overlay
      model={model}
      locale={locale}
      collapsed={collapsed}
      onCollapsedChange={(next) => {
        setCollapsed(next);
        preference.setValue(next).catch(() => undefined);
      }}
    />
  );
};
