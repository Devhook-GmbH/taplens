import type { en } from '../i18n/en';

/**
 * What the released extension really does today (consumer protection: no claim for a feature that
 * is not shipped). Positions follow the English master lists; the mapped tuple types make the
 * compiler reject a list whose length drifts from the copy. Flip an entry to 'live' in the same
 * change that ships the feature.
 */
export type Availability = 'live' | 'soon';
type Each<T extends readonly unknown[]> = { readonly [K in keyof T]: Availability };

/**
 * Extension 0.3.0 (detection, overlay with draw odds, archetype check, history, win rates, PDF).
 * Release switch: flip to 'live' in the commit that follows its approval on the stores, so the
 * landing never claims a feature users cannot install yet (docs/store-listing-0.3.0.md, B5).
 */
const EXTENSION_0_3_0: Availability = 'soon';

/** Feature grid, in order: detection, overlay, archetype check, history, win rates, PDF export. */
export const FEATURE_AVAILABILITY: Each<typeof en.features.items> = [
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
];

/**
 * Free plan list, in order: detection, overlay, history, win rates, PDF, game 2/3 reminder,
 * optional account + sync, bug reports.
 */
export const FREE_PLAN_AVAILABILITY: Each<typeof en.pricing.free.items> = [
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  'soon', // "how you sided last time" before games 2/3: roadmap step 7, not in 0.3.0
  'soon', // optional account + cloud sync: behind a flag until it ships (ADR-0013)
  'live',
];

/** Pairs each item with its availability (same order as the lists above). */
export const withAvailability = <T>(items: readonly T[], availability: readonly Availability[]) =>
  items.map((item, i) => ({ item, soon: availability[i] !== 'live' }));
