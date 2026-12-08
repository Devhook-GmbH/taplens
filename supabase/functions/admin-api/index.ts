// Admin dashboard API (Supabase Edge Function, Deno). Thin adapter around the shared, unit-tested
// use cases in packages/shared/src/domain/admin.ts.
//
// Security model (ADR-0007): the gateway verifies the JWT (verify_jwt = true); this function then
//   1. re-reads the user from Supabase Auth and requires the e-mail to be in ADMIN_EMAILS (secret);
//   2. queries with the CALLER's JWT — never the service role — so the database RLS policies and
//      the `admin_overview()` role check apply as a second, independent layer.
import { createClient } from '@supabase/supabase-js';
import {
  type AdminIdentity,
  type AdminPorts,
  handleAdminRequest,
  parseAdminEmails,
} from '../../../packages/shared/src/domain/admin.ts';

const MAX_BODY_BYTES = 4 * 1024;
const REPORT_COLUMNS = 'id, created_at, status, resolved_at, description, snapshot';

const allowList = parseAdminEmails(Deno.env.get('ADMIN_EMAILS'));
// The landing origin that serves /admin (set from vars.PUBLIC_SITE_URL by the backend workflow).
const allowedOrigins = new Set(
  (Deno.env.get('ADMIN_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
);

const json = (status: number, body: unknown, origin: string | null) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'access-control-allow-origin': origin ?? 'null',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'authorization, apikey, content-type',
      vary: 'origin',
    },
  });

/** Throws only an error code: database messages may contain identifiers and are never logged or returned. */
const check = <T>(result: { data: T; error: { code?: string } | null }): T => {
  if (result.error) {
    console.error('admin-api query failed', result.error.code ?? 'unknown');
    throw new Error('query_failed');
  }
  return result.data;
};

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const allowed = origin !== null && allowedOrigins.has(origin) ? origin : null;

  if (req.method === 'OPTIONS') return json(allowed ? 204 : 403, null, allowed);
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, allowed);
  if (!allowed) return json(403, { error: 'origin_not_allowed' }, null);

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'payload_too_large' }, allowed);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'invalid-request' }, allowed);
  }

  const token = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let identity: AdminIdentity | null = null;
  if (token) {
    const { data, error } = await supabase.auth.getUser(token);
    if (!error && data.user) {
      identity = {
        email: data.user.email ?? null,
        emailConfirmed: Boolean(data.user.email_confirmed_at),
        role: data.user.app_metadata?.role,
      };
    }
  }

  const ports: AdminPorts = {
    overview: async () => check(await supabase.rpc('admin_overview')),
    listBugReports: async ({ status, limit }) => {
      let query = supabase
        .from('bug_reports')
        .select(REPORT_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (status !== 'all') query = query.eq('status', status);
      return check(await query) ?? [];
    },
    setBugReportStatus: async (id, status) =>
      check(
        await supabase
          .from('bug_reports')
          .update({ status })
          .eq('id', id)
          .select(REPORT_COLUMNS)
          .maybeSingle(),
      ),
  };

  const result = await handleAdminRequest({ identity, allowList, body, ports });
  return json(result.status, result.body, allowed);
});
