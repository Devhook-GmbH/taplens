import { redactText } from '@taplens/shared';

/** Fixes for setup errors whose cause the error code alone already proves. */
const HINTS: Partial<Record<string, string>> = {
  restricted_api_key:
    'RESEND_API_KEY is a sending-only key: Broadcasts need a Full access key (docs/setup-secrets.md).',
};

/**
 * One log line with Resend's complete error (`name`, `statusCode`, `message`) as JSON, so a failure
 * is never reduced to a bare code. The message is the API's own explanation, not our request, but it
 * may echo request data: it passes through `redactText` (e-mail addresses, tokens/keys, IPs, URL
 * queries) and is capped. Never pass request bodies, headers or env values here.
 */
export const describeResendError = (step: string, error: unknown): string[] => {
  const source = (typeof error === 'object' && error !== null ? error : {}) as Record<string, unknown>;
  const name = typeof source.name === 'string' ? source.name : 'unknown';
  const detail = {
    name,
    statusCode: typeof source.statusCode === 'number' ? source.statusCode : null,
    message: typeof source.message === 'string' ? redactText(source.message, 300) : '',
  };
  const hint = HINTS[name];
  return [`Resend: ${step} failed ${JSON.stringify(detail)}`, ...(hint ? [hint] : [])];
};
