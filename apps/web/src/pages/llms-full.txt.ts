import type { APIRoute } from 'astro';
import { env } from '../config/env';
import { t } from '../i18n';
import { buildLlmsFullTxt } from '../lib/llms';

export const GET: APIRoute = () =>
  new Response(buildLlmsFullTxt(env, t('en')), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
