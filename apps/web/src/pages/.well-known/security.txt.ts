import type { APIRoute } from 'astro';
import { env } from '../../config/env';
import { securityTxt } from '../../lib/security-txt';

export const GET: APIRoute = () =>
  new Response(securityTxt(env, new Date()), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
