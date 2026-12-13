import type { en } from '../i18n/en';

/**
 * What the released extension really does today (consumer protection: no claim for a feature that
 * is not shipped). Positions follow the English master lists; the mapped tuple types make the
 * compiler reject a list whose length drifts from the copy. Flip an entry to 'live' in the same
 * change that ships the feature.
 */
export type Availability = 'live' | 'soon';
type Each<T extends readonly unknown[]> = { readonly [K in keyof T]: Availability };

/** Feature grid, in order: detection, overlay, archetype check, history, win rates, PDF export. */
export const FEATURE_AVAILABILITY: Each<typeof en.features.items> = [
  'soon',
  'soon',
  'soon',
  'soon',
  'soon',
  'soon',
];

/**
 * Free plan list, in order: detection, overlay, history, win rates, PDF, game 2/3 reminder,
 * optional account + sync, bug reports.
 */
export const FREE_PLAN_AVAILABILITY: Each<typeof en.pricing.free.items> = [
  'soon',
  'soon',
  'soon',
  'soon',
  'soon',
  'soon',
  'soon',
  'live',
];

/** Pairs each item with its availability (same order as the lists above). */
export const withAvailability = <T>(items: readonly T[], availability: readonly Availability[]) =>
  items.map((item, i) => ({ item, soon: availability[i] !== 'live' }));
