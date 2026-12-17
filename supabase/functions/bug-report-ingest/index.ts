// Bug-report ingest (Supabase Edge Function, Deno). Called by the extension only after the user has
// reviewed the diagnostic snapshot. Reuses the shared privacy contract and redaction: one schema,
// two runtimes, and the server never trusts the client's redaction.
import { createClient } from '@supabase/supabase-js';
import { parseAdminEmails } from '../../../packages/shared/src/domain/admin.ts';
import { sanitizeBugReportSubmission } from '../../../packages/shared/src/domain/bug-report.ts';
import { createBugReportNotifier } from '../../../packages/shared/src/domain/bug-report-notification.ts';
import { useEnglishErrors } from '../../../packages/shared/src/zod.ts';
import {
  allowedOrigin,
  jsonResponder,
  parseOrigins,
  QUOTA_EXCEEDED_CODE,
  supportRedirect,
} from '../_shared/http.ts';

// 100 diagnostic events × ≤ 500 chars + metadata + 1 000-char description, with headroom.
const MAX_BODY_BYTES = 96 * 1024;

useEnglishErrors(); // same issue messages as classic zod (ADR-0018)

// Extension origins only (chrome-extension://<id>, moz-extension://* for Firefox), shared with
// telemetry-ingest.
const json = jsonResponder({ allowHeaders: 'content-type' });

const allowedOrigins = parseOrigins(Deno.env.get('TELEMETRY_ALLOWED_ORIGINS'));
const siteUrl = Deno.env.get('SITE_URL');

// The admins get an e-mail with the report's id only (ADR-0044). Unset configuration = no e-mail.
const notify = createBugReportNotifier({
  apiKey: Deno.env.get('RESEND_API_KEY'),
  from: Deno.env.get('RESEND_FROM'),
  to: parseAdminEmails(Deno.env.get('ADMIN_EMAILS')),
  siteUrl,
  fetch,
});

Deno.serve(async (req) => {
  // A browser tab (the "report form" link of builds up to 0.4.0) lands on the support page.
  const navigation = supportRedirect(req, siteUrl);
  if (navigation) return navigation;

  const allowed = allowedOrigin(req, allowedOrigins);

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
  const { data, error } = await supabase
    .from('bug_reports')
    .insert({ snapshot: report.snapshot, description: report.description ?? null })
    .select('id')
    .single();

  if (error?.code === QUOTA_EXCEEDED_CODE) return json(429, { error: 'rate_limited' }, allowed);
  if (error || typeof data?.id !== 'string') {
    console.error('bug report insert failed', error?.code ?? 'no id');
    return json(500, { error: 'storage_failed' }, allowed);
  }

  // Best effort, never fails the request: the report is stored either way. Result codes only.
  const notified = await notify(data.id);
  if (notified === 'failed') console.error('bug report notification failed');

  // The id is the user's reference for follow-ups (support page); it identifies the report, not them.
  return json(202, { accepted: true, id: data.id }, allowed);
});
