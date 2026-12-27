import type { WebEnv } from '@taplens/shared/env';

const DAY_MS = 86_400_000;
/** RFC 9116 §2.5.5 recommends an Expires value less than a year ahead; every deploy renews it. */
export const SECURITY_TXT_LIFETIME_DAYS = 364;

/**
 * /.well-known/security.txt (RFC 9116): where to report a vulnerability, mirroring SECURITY.md.
 * Contacts in order of preference: GitHub private vulnerability reporting (only while the public
 * repository is configured, a GitHub URL), then the privacy e-mail SECURITY.md points to.
 * `now` is injected so the output is deterministic in tests; Expires is midnight UTC.
 */
export const securityTxt = (env: WebEnv, now: Date): string => {
  const configured = env.PUBLIC_SOURCE_REPO_URL;
  const repo = configured?.endsWith('/') ? configured.slice(0, -1) : configured;
  const expires = new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS + SECURITY_TXT_LIFETIME_DAYS * DAY_MS);
  return [
    ...(repo ? [`Contact: ${repo}/security/advisories/new`] : []),
    `Contact: mailto:${env.PUBLIC_PRIVACY_EMAIL}`,
    `Expires: ${expires.toISOString()}`,
    ...(repo ? [`Policy: ${repo}/security/policy`] : []),
    'Preferred-Languages: en, it',
    `Canonical: ${env.PUBLIC_SITE_URL}/.well-known/security.txt`,
    '',
  ].join('\n');
};
