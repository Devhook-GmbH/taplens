import type { WebEnv } from '@taplens/shared/env';
import type { Dictionary } from '../i18n';

/**
 * /llms.txt (https://llmstxt.org) — a concise, factual Markdown brief for generative engines (GEO).
 * Generated from the same dictionary as the page, so answers never drift from the site copy.
 */
export const buildLlmsTxt = (env: WebEnv, dict: Dictionary): string => {
  const lines = [
    '# TapLens',
    '',
    `> ${dict.meta.description}`,
    '',
    `TapLens is a Manifest V3 browser extension by ${env.PUBLIC_COMPANY_LEGAL_NAME} (${env.PUBLIC_COMPANY_URL}).`,
    'It is compatible with the endstep.cc web client and is not affiliated with Endstep or Wizards of the Coast.',
    '',
    '## Features (Free plan)',
    ...dict.pricing.free.items.map((item) => `- ${item}`),
    '',
    `## Pro plan (${dict.pricing.pro.price} ${dict.pricing.pro.cadence}, or Lifetime)`,
    ...dict.pricing.pro.items.map((item) => `- ${item}`),
    '',
    '## Privacy',
    dict.privacy.body,
    '',
    '## FAQ',
    ...dict.faq.items.flatMap((item) => [`### ${item.q}`, item.a, '']),
    '## Links',
    `- [Home](${env.PUBLIC_SITE_URL}/en)`,
    `- [Install from the Chrome Web Store](${env.PUBLIC_CHROME_WEB_STORE_URL})`,
    `- [Privacy Policy](${env.PUBLIC_SITE_URL}/privacy)`,
    `- [Contact](mailto:${env.PUBLIC_CONTACT_EMAIL})`,
    '',
  ];
  return lines.join('\n');
};
