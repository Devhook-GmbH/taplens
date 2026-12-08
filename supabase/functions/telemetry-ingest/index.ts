// Anonymous sideboard telemetry ingest (Supabase Edge Function, Deno).
// Reuses the exact Zod privacy contract shipped to the extension — one schema, two runtimes.
import { createClient } from '@supabase/supabase-js';
import { SideboardTelemetryEventSchema } from '../../../packages/shared/src/schemas/telemetry.ts';

const MAX_BODY_BYTES = 8 * 1024;
const MAX_EVENTS_PER_REQUEST = 10;

const json = (status: number, body: unknown, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      // Extension origins only (chrome-extension://<id>); configured via Function secrets.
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

  const parsed = SideboardTelemetryEventSchema.array().max(MAX_EVENTS_PER_REQUEST).safeParse(body);
  // Never echo payloads or headers back, never log the client IP.
  if (!parsed.success) return json(422, { error: 'invalid_event' }, allowed);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: { persistSession: false },
    },
  );

  const { error } = await supabase.from('sideboard_events').insert(
    parsed.data.map((e) => ({
      schema_version: e.schemaVersion,
      iso_week: e.isoWeek,
      format: e.format,
      player_archetype_id: e.playerArchetypeId,
      opponent_archetype_id: e.opponentArchetypeId,
      game_number: e.gameNumber,
      on_the_play: e.onThePlay,
      side_in: e.sideIn,
      side_out: e.sideOut,
      result: e.result,
    })),
  );

  if (error) {
    console.error('telemetry insert failed', error.code);
    return json(500, { error: 'storage_failed' }, allowed);
  }
  return json(202, { accepted: parsed.data.length }, allowed);
});
