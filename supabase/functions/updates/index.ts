// Release-update e-mails with double opt-in (Supabase Edge Function, Deno; ADR-0027). The landing's
// plain HTML form posts here; every answer is a 303 back to the landing's /updates page. All the
// logic (validation, limits, token, e-mail, redirects) lives in packages/shared/src/updates and is
// unit-tested there; this file only wires the runtime: env, the database RPCs and Resend.
import { createClient } from '@supabase/supabase-js';
import {
  type ClaimResult,
  createResendPorts,
  createUpdatesHandler,
  UPDATES_LIMITS,
} from '../../../packages/shared/src/updates/index.ts';
import { useEnglishErrors } from '../../../packages/shared/src/zod.ts';

useEnglishErrors(); // same issue messages as classic zod (ADR-0018)

const required = (name: string): string => {
  const value = Deno.env.get(name);
  // Names only, never values (secrets-and-configuration rule).
  if (!value) throw new Error(`updates: missing function secret ${name}`);
  return value;
};

const serviceRoleKey = required('SUPABASE_SERVICE_ROLE_KEY');
const db = createClient(required('SUPABASE_URL'), serviceRoleKey, { auth: { persistSession: false } });
const resend = createResendPorts({
  apiKey: required('RESEND_API_KEY'),
  from: required('RESEND_FROM'),
  segmentId: required('RESEND_SEGMENT_ID'),
  fetch,
});

const CLAIMS: ReadonlySet<string> = new Set<ClaimResult>(['ok', 'cooldown', 'busy']);

const handle = createUpdatesHandler(
  {
    siteUrl: required('UPDATES_SITE_URL'),
    // The token key is derived (HKDF, purpose-labelled) from the project's service-role secret: no
    // extra secret to provision, and tokens live 48 h, so a key rotation only voids pending links.
    tokenSecret: serviceRoleKey,
    // Error codes only: never an address, a token, a body or a header (privacy rule).
    log: (event) => console.error(`updates: ${event}`),
  },
  {
    async claim(email) {
      const { data, error } = await db.rpc('claim_update_confirmation', {
        p_email: email,
        p_cooldown_minutes: UPDATES_LIMITS.cooldownMinutes,
        p_per_day: UPDATES_LIMITS.perAddressPerDay,
        p_global_per_hour: UPDATES_LIMITS.globalPerHour,
      });
      if (error || typeof data !== 'string' || !CLAIMS.has(data)) {
        throw new Error(`claim failed (${error?.code ?? 'unexpected result'})`);
      }
      return data as ClaimResult;
    },
    sendConfirmation: resend.sendConfirmation,
    subscribe: resend.subscribe,
    async recordConsent(email) {
      const { error } = await db.rpc('record_update_consent', { p_email: email });
      if (error) throw new Error(`consent record failed (${error.code})`);
    },
  },
);

Deno.serve(handle);
