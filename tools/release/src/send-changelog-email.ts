/**
 * Sends the release changelog as a Resend broadcast to the subscribers segment.
 * Runs only in GitHub Actions (release workflow). All inputs come from env, validated by Zod.
 * Idempotent per tag (looked up by broadcast name): re-running the job never double-sends.
 */
import { parseEnv, ReleaseEmailEnvSchema } from '@taplens/shared/env';
import { Resend } from 'resend';
import { renderChangelogEmail } from './changelog-email';

const env = parseEnv(ReleaseEmailEnvSchema, process.env, 'release-email');
const email = renderChangelogEmail({ tag: env.RELEASE_TAG, notes: env.RELEASE_NOTES, siteUrl: env.SITE_URL });

if (env.DRY_RUN === 'true') {
  console.info(`[dry-run] would send "${email.subject}" to segment ${env.RESEND_SEGMENT_ID.slice(0, 4)}…`);
  process.exit(0);
}

const resend = new Resend(env.RESEND_API_KEY);
const name = `changelog ${env.RELEASE_TAG}`;

/** Fixes for the setup errors seen in practice: fixed text, never values. */
const HINTS: Partial<Record<string, string>> = {
  restricted_api_key:
    'RESEND_API_KEY is a sending-only key: Broadcasts need a Full access key (docs/setup-secrets.md).',
  validation_error:
    'Most often the RESEND_FROM domain is not verified on Resend: publish its records via EMAIL_DNS_RECORDS_JSON and the infra workflow (docs/setup-secrets.md).',
};

const fail = (step: string, error: { name?: string } | null | undefined): never => {
  // Error names only: API responses may echo request data.
  console.error(`Resend: ${step} failed (${error?.name ?? 'unknown'})`);
  const hint = HINTS[error?.name ?? ''];
  if (hint) console.error(hint);
  process.exit(1);
};

// Idempotency: a re-run of the release job must never e-mail subscribers twice.
const existing = await resend.broadcasts.list();
if (existing.error) fail('list', existing.error);
const previous = existing.data?.data.find((b) => b.name === name);
if (previous && previous.status !== 'draft') {
  console.info(`Broadcast for ${env.RELEASE_TAG} already ${previous.status}; nothing to do.`);
  process.exit(0);
}

let broadcastId = previous?.id;
if (!broadcastId) {
  const created = await resend.broadcasts.create({
    name,
    segmentId: env.RESEND_SEGMENT_ID,
    from: env.RESEND_FROM,
    subject: email.subject,
    previewText: email.previewText,
    html: email.html,
    text: email.text,
  });
  if (created.error || !created.data) fail('create', created.error);
  broadcastId = created.data?.id;
}

const sent = await resend.broadcasts.send(broadcastId ?? '');
if (sent.error) fail('send', sent.error);
console.info(`Changelog broadcast ${broadcastId} queued for ${env.RELEASE_TAG}.`);
