import type { APIRoute } from 'astro';
import { env } from '../config/env';
import { robotsTxt } from '../lib/robots';

export const GET: APIRoute = () =>
  new Response(robotsTxt(env.PUBLIC_SITE_URL), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
