/**
 * robots.txt: the landing is public marketing content, so search engines and AI crawlers are
 * welcome (GEO), listed explicitly so the intent is unambiguous. The admin dashboard (also noindex)
 * and the 404 page are excluded for everyone.
 */
export const SEARCH_BOTS = ['Googlebot', 'Bingbot', 'DuckDuckBot', 'Applebot', 'YandexBot'] as const;
/** AI assistants, AI search and model-training crawlers (vendor-documented user agents). */
export const AI_BOTS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'Claude-SearchBot',
  'Claude-User',
  'ClaudeBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'DuckAssistBot',
  'MistralAI-User',
  'meta-externalagent',
  'CCBot',
] as const;

const PRIVATE_PATHS = ['/admin', '/404'] as const;

export const robotsTxt = (siteUrl: string): string => {
  const group = (agents: readonly string[]) => [
    ...agents.map((agent) => `User-agent: ${agent}`),
    'Allow: /',
    ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`),
    '',
  ];
  return [
    '# TapLens: public landing page. Search engines and AI assistants may crawl and cite it.',
    `# Concise brief for LLMs: ${siteUrl}/llms.txt · full text: ${siteUrl}/llms-full.txt`,
    '',
    '# Search engines',
    ...group(SEARCH_BOTS),
    '# AI search, assistants and training',
    ...group(AI_BOTS),
    '# Everyone else',
    ...group(['*']),
    `Sitemap: ${siteUrl}/sitemap-index.xml`,
    '',
  ].join('\n');
};
