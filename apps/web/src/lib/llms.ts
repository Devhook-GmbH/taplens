import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import type { WebEnv } from '@taplens/shared/env';
import { FORMAT_LABELS, FORMATS } from '@taplens/shared/formats';
import { interpolate, LOCALE_NAMES } from '@taplens/shared/i18n';
import { type Dictionary, localePath, locales } from '../i18n';
import {
  type Availability,
  FEATURE_AVAILABILITY,
  FIREFOX_ADDON,
  FREE_PLAN_AVAILABILITY,
  supportedPlatforms,
  withAvailability,
} from './availability';
import { interpolateSentence } from './rich-text';

/**
 * /llms.txt (https://llmstxt.org) — a concise, factual Markdown brief for generative engines (GEO).
 * Generated from the same dictionary as the page, so answers never drift from the site copy.
 */
const url = (env: WebEnv, path: string) => `${env.PUBLIC_SITE_URL}${path === '/' ? '' : path}`;

/** Where it installs today, following the Firefox release switch: never claims a store it is not in. */
export const browserSupportLines = (env: WebEnv, firefox: Availability = FIREFOX_ADDON): string[] => [
  `- Supported: ${supportedPlatforms(firefox)}.`,
  `- Install: ${env.PUBLIC_CHROME_WEB_STORE_URL} (Chrome Web Store; Edge and Brave install from it too).`,
  firefox === 'live'
    ? `- Install on Firefox: ${env.PUBLIC_FIREFOX_ADD_ONS_URL} (Firefox Add-ons).`
    : '- Firefox: coming soon (not on addons.mozilla.org yet).',
  '- Safari: not supported yet.',
  '- Mobile browsers: not supported (endstep.cc is played on desktop).',
];

export const buildLlmsTxt = (env: WebEnv, dict: Dictionary): string => {
  const lines = [
    '# TapLens',
    '',
    `> ${dict.meta.description}`,
    '',
    `TapLens is a Manifest V3 browser extension by ${env.PUBLIC_COMPANY_LEGAL_NAME} (${env.PUBLIC_COMPANY_URL}).`,
    `It is a match tracker compatible with the endstep.cc web client (${ENDSTEP_ORIGIN}) and is not affiliated with Endstep or Wizards of the Coast.`,
    '',
    '- Category: browser extension (game utility), a match tracker for Magic: The Gathering.',
    '- For: Magic: The Gathering players who play on the endstep.cc web client in a desktop browser.',
    '- Scope: it records matches played on endstep.cc only, not on MTG Arena or Magic Online.',
    '',
    '## Features',
    'Everything is free: there is no paid plan. Items marked (coming soon) are not in the released extension yet.',
    ...withAvailability(dict.features.items, FEATURE_AVAILABILITY).map(
      ({ item, soon }) => `- **${item.title}**${soon ? ' (coming soon)' : ''}: ${item.body}`,
    ),
    '',
    `## Price: ${dict.pricing.free.price}, ${dict.pricing.free.cadence}`,
    ...withAvailability(dict.pricing.free.items, FREE_PLAN_AVAILABILITY).map(
      ({ item, soon }) => `- ${item}${soon ? ' (coming soon)' : ''}`,
    ),
    '',
    '## Browser support',
    ...browserSupportLines(env),
    '',
    '## Formats',
    `Matches are recorded in any format played on endstep.cc. Formats it names: ${FORMATS.filter(
      (f) => f !== 'other',
    )
      .map((f) => FORMAT_LABELS[f])
      .join(', ')}; anything else is recorded as "${FORMAT_LABELS.other}".`,
    '',
    '## Privacy',
    dict.privacy.body,
    '',
    '## About',
    ...dict.about.body.map((p) => interpolateSentence(p, { company: env.PUBLIC_COMPANY_LEGAL_NAME })),
    `Website: ${env.PUBLIC_COMPANY_URL}`,
    ...(env.PUBLIC_SOURCE_REPO_URL
      ? [`Source code: ${env.PUBLIC_SOURCE_REPO_URL} (open source, Apache-2.0 license).`]
      : []),
    '',
    '## FAQ',
    ...dict.faq.items.flatMap((item) => [`### ${item.q}`, item.a, '']),
    '## Languages',
    'The site, the legal pages and the extension are available in five languages (English is the default):',
    ...locales.map(
      (l) =>
        `- ${LOCALE_NAMES[l]} (${l}): ${url(env, localePath(l))} · privacy: ${url(env, localePath(l, '/privacy'))}`,
    ),
    '',
    '## Links',
    `- [Home](${url(env, '/')})`,
    `- [Full text for LLMs (features, FAQ, privacy and cookie policy)](${url(env, '/llms-full.txt')})`,
    `- [${env.PUBLIC_COMPANY_LEGAL_NAME}](${env.PUBLIC_COMPANY_URL})`,
    `- [endstep.cc (compatible game client)](${ENDSTEP_ORIGIN})`,
    `- [Install from the Chrome Web Store](${env.PUBLIC_CHROME_WEB_STORE_URL})`,
    ...(FIREFOX_ADDON === 'live'
      ? [`- [Install from Firefox Add-ons](${env.PUBLIC_FIREFOX_ADD_ONS_URL})`]
      : []),
    `- [Privacy Policy](${url(env, '/privacy')})`,
    `- [Cookie Policy](${url(env, '/cookie')})`,
    `- [Support and bug reports](${url(env, '/support')})`,
    ...(env.PUBLIC_SOURCE_REPO_URL
      ? [`- [Source code (open source, Apache-2.0)](${env.PUBLIC_SOURCE_REPO_URL})`]
      : []),
    `- [Contact](mailto:${env.PUBLIC_CONTACT_EMAIL})`,
    '',
  ];
  return lines.join('\n');
};

/** Legal texts as Markdown: the dictionary markup is already Markdown; only placeholders are filled. */
const legalMarkdown = (env: WebEnv, doc: Dictionary['legal']['privacy'] | Dictionary['legal']['cookie']) => {
  const params = {
    company: env.PUBLIC_COMPANY_LEGAL_NAME,
    address: env.PUBLIC_COMPANY_ADDRESS,
    vatId: env.PUBLIC_COMPANY_VAT_ID,
    privacyEmail: env.PUBLIC_PRIVACY_EMAIL,
  };
  return doc.sections.flatMap((section) => [
    `### ${section.heading}`,
    ...section.paragraphs.map((p) => interpolate(p, params)),
    ...section.items.map((item) => `- ${interpolate(item, params)}`),
    '',
  ]);
};

/**
 * /llms-full.txt — the complete site content in one Markdown file, so a generative engine can
 * answer (and cite) without crawling every page: brief + pricing details + legal texts.
 */
export const buildLlmsFullTxt = (env: WebEnv, dict: Dictionary): string =>
  [
    buildLlmsTxt(env, dict).trimEnd(),
    '',
    '## Product details',
    `- ${dict.hero.lede}`,
    ...dict.hero.trust.map((item) => `- ${item}`),
    ...dict.privacy.points.map((item) => `- ${item}`),
    '',
    `## ${dict.legal.privacy.title}`,
    `Source: ${url(env, '/privacy')}. ${dict.legal.reviewNote}`,
    '',
    ...legalMarkdown(env, dict.legal.privacy),
    `## ${dict.legal.cookie.title}`,
    `Source: ${url(env, '/cookie')}`,
    '',
    ...legalMarkdown(env, dict.legal.cookie),
    '## Legal notice',
    `${env.PUBLIC_COMPANY_LEGAL_NAME}, ${env.PUBLIC_COMPANY_ADDRESS}, ${dict.footer.vat} ${env.PUBLIC_COMPANY_VAT_ID}.`,
    dict.footer.disclaimer,
    '',
  ].join('\n');
