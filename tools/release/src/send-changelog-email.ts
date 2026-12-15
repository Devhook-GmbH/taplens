/**
 * Sends the release changelog as a Resend broadcast to the subscribers segment.
 * Runs only in GitHub Actions (release workflow). All inputs come from env, validated by Zod.
 * Idempotent per tag (looked up by broadcast name): re-running the job never double-sends.
 */
import { parseEnv, ReleaseEmailEnvSchema } from '@taplens/shared/env';
import { Resend } from 'resend';
import { audienceState } from './audience';
import { renderChangelogEmail } from './changelog-email';
import { describeResendError } from './resend-error';

const env = parseEnv(ReleaseEmailEnvSchema, process.env, 'release-email');
const email = renderChangelogEmail({ tag: env.RELEASE_TAG, notes: env.RELEASE_NOTES, siteUrl: env.SITE_URL });

if (env.DRY_RUN === 'true') {
  console.info(`[dry-run] would send "${email.subject}" to segment ${env.RESEND_SEGMENT_ID.slice(0, 4)}…`);
  process.exit(0);
}

const resend = new Resend(env.RESEND_API_KEY);
const name = `changelog ${env.RELEASE_TAG}`;

const fail = (step: string, error: unknown): never => {
  for (const line of describeResendError(step, error)) console.error(line);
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

// Nobody to reach (no subscribers yet, or all unsubscribed): Resend would refuse the send with 422.
// Not a failure: the release is out; later subscribers get the next changelog. No draft is created.
const contacts = await resend.contacts.list({ segmentId: env.RESEND_SEGMENT_ID, limit: 100 });
if (contacts.error || !contacts.data) fail('contacts', contacts.error);
const audience = audienceState(contacts.data?.data ?? [], contacts.data?.has_more ?? false);
if (audience !== 'reachable') {
  const why = audience === 'empty' ? 'has no contacts yet' : 'has only unsubscribed contacts';
  console.info(`::notice::The subscribers segment ${why}: no changelog e-mail for ${env.RELEASE_TAG}.`);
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
