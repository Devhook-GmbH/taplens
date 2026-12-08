import { SignatureArchetypeEstimator } from '@taplens/shared';
import { Overlay } from '@taplens/ui';
import { useEffect, useMemo, useState } from 'react';
import { seedArchetypes } from '../../lib/archetypes/seed';
import type { DetectorState, MatchDetector } from '../../lib/detection/match-detector';
import { type LanguagePreference, useLocale } from '../../lib/i18n';
import { toOverlayViewModel } from '../../lib/overlay/view-model';

const estimator = new SignatureArchetypeEstimator(seedArchetypes);

/** Port for the persisted collapsed preference (chrome.storage in production, fakes in tests). */
export interface CollapsedPreference {
  getValue(): Promise<boolean>;
  setValue(value: boolean): Promise<void>;
  watch(callback: (value: boolean) => void): () => void;
}

export const OverlayApp = ({
  detector,
  preference,
  language,
  languages,
}: {
  detector: MatchDetector;
  preference: CollapsedPreference;
  /** Shared UI-language preference: changing it in the popup re-renders the overlay instantly. */
  language: LanguagePreference;
  /** Browser languages in priority order (used while the preference is "auto"). */
  languages: readonly string[];
}) => {
  const { locale } = useLocale(language, languages);
  const [state, setState] = useState<DetectorState>(detector.current);
  const [collapsed, setCollapsed] = useState<boolean | undefined>(undefined);

  useEffect(() => detector.subscribe(setState), [detector]);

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

  const model = useMemo(() => toOverlayViewModel(state, estimator), [state]);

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
