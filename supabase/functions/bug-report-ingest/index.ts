// Bug-report ingest (Supabase Edge Function, Deno). Called by the extension only after the user has
// reviewed the diagnostic snapshot. Reuses the shared privacy contract and redaction: one schema,
// two runtimes, and the server never trusts the client's redaction.
import { createClient } from '@supabase/supabase-js';
import { sanitizeBugReportSubmission } from '../../../packages/shared/src/domain/bug-report.ts';

// 100 diagnostic events × ≤ 500 chars + metadata + 1 000-char description, with headroom.
const MAX_BODY_BYTES = 96 * 1024;

const json = (status: number, body: unknown, origin: string | null) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      // Extension origins only (chrome-extension://<id>), shared with telemetry-ingest.
      'access-control-allow-origin': origin ?? 'null',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      vary: 'origin',
    },
  });

const allowedOrigins = new Set(
  (Deno.env.get('TELEMETRY_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
);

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
    return json(400, { error: 'invalid_json' }, allowed);
  }

  const report = sanitizeBugReportSubmission(body);
  // Never echo payloads or headers back, never log the client IP or the report content.
  if (!report) return json(422, { error: 'invalid_report' }, allowed);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: { persistSession: false },
    },
  );
  const { error } = await supabase
    .from('bug_reports')
    .insert({ snapshot: report.snapshot, description: report.description ?? null });

  if (error) {
    console.error('bug report insert failed', error.code);
    return json(500, { error: 'storage_failed' }, allowed);
  }
  return json(202, { accepted: true }, allowed);
});
