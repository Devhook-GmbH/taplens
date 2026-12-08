import type { APIRoute } from 'astro';
import { env } from '../config/env';

export const GET: APIRoute = () =>
  new Response(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /404',
      '',
      `Sitemap: ${env.PUBLIC_SITE_URL}/sitemap-index.xml`,
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
