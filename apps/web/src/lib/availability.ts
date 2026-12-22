import type { en } from '../i18n/en';
import type { Dictionary } from '../i18n/types';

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
 * Live since 2026-12-17: published (public) on the Chrome Web Store (docs/store-listing-0.3.0.md, B5).
 */
const EXTENSION_0_3_0: Availability = 'live';

/**
 * Extension 0.4.0: sideboard memory per matchup shown between games (ADR-0030/0032), opponent
 * copies and hand reveals (ADR-0028/0032/0034), warm Tabletop palette (ADR-0023), Decks page with
 * share card and smart import, match notes, play/draw split (ADR-0041), 2-page PDF (ADR-0036).
 * Live since 2026-12-17; 0.5.0 (live metagame for every listed deck, Duel Commander by commander,
 * ADR-0046/0051) is the public Chrome Web Store version since 2026-12-18.
 */
const EXTENSION_NEXT: Availability = 'live';

/**
 * Feature grid, in order: detection, overlay (copies, reveals, Tabletop), sideboard memory, Decks
 * page, win rates + archetype check, 2-page PDF export.
 */
export const FEATURE_AVAILABILITY: Each<typeof en.features.items> = [
  EXTENSION_0_3_0,
  EXTENSION_NEXT,
  EXTENSION_NEXT,
  EXTENSION_NEXT,
  EXTENSION_0_3_0,
  EXTENSION_NEXT,
];

/**
 * Free plan list, in order: detection, overlay, history, win rates, PDF, sideboard memory between
 * games, optional account + sync, bug reports.
 */
export const FREE_PLAN_AVAILABILITY: Each<typeof en.pricing.free.items> = [
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_0_3_0,
  EXTENSION_NEXT, // sideboard memory per matchup between games: not in 0.3.0
  'soon', // optional account + cloud sync: behind a flag until it ships (ADR-0013)
  'live',
];

/** Pairs each item with its availability (same order as the lists above). */
export const withAvailability = <T>(items: readonly T[], availability: readonly Availability[]) =>
  items.map((item, i) => ({ item, soon: availability[i] !== 'live' }));

/**
 * Firefox add-on (store doc B6). Live since 2026-12-22: 0.6.0 public on addons.mozilla.org, later
 * versions submitted by the release workflow (ENABLE_AMO_SUBMIT). While 'soon', the hero strip and
 * the FAQ named Firefox only as coming soon and the meta description named installable browsers
 * only; 'live' names it everywhere and points the store CTAs at Firefox Add-ons in Firefox
 * (campaign.ts › storeCtaAttributes).
 */
export const FIREFOX_ADDON: Availability = 'live';

/** Positions of the browser copy in the master lists: hero trust strip and FAQ "Which browsers…". */
const TRUST_BROWSERS = 2;
export const FAQ_BROWSERS = 2;

/** Copy of a fixed-length list with one entry replaced (`map` keeps the length: the tuple type holds). */
const replaceAt = <T extends readonly unknown[]>(list: T, index: number, value: T[number]): T =>
  list.map((item, i) => (i === index ? value : item)) as unknown as T;

/** The dictionary with the browser copy matching what users can install (meta, hero, FAQ). */
export const withSupportedBrowsers = (dict: Dictionary, firefox: Availability = FIREFOX_ADDON): Dictionary =>
  firefox !== 'live'
    ? dict
    : {
        ...dict,
        meta: { ...dict.meta, description: dict.firefox.description },
        hero: {
          ...dict.hero,
          trust: replaceAt(dict.hero.trust, TRUST_BROWSERS, dict.firefox.trust),
        },
        faq: {
          ...dict.faq,
          items: replaceAt(dict.faq.items, FAQ_BROWSERS, {
            ...dict.faq.items[FAQ_BROWSERS],
            a: dict.firefox.faqBrowsers,
          }),
        },
      };

/** schema.org `operatingSystem` of the extension, following the same switch. */
export const supportedPlatforms = (firefox: Availability = FIREFOX_ADDON): string =>
  firefox === 'live'
    ? 'Chrome, Microsoft Edge, Brave (Chromium, Manifest V3), Firefox 142+'
    : 'Chrome, Microsoft Edge, Brave (Chromium, Manifest V3)';
