/**
 * Redaction helpers for anything that could leave the device (bug reports, logs).
 * Defence in depth: snapshots are already allow-listed by schema; this scrubs free text.
 */

const PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]'],
  // URLs: keep origin + path shape, drop query and fragment (tokens, session ids, usernames).
  [/\b(https?:\/\/[^\s?#"']+)(?:[?#][^\s"']*)?/gi, '$1'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  [/\b(?:[A-F0-9]{1,4}:){4,7}[A-F0-9]{1,4}\b/gi, '[ip]'],
  // JWTs and long opaque tokens.
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token]'],
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[token]'],
  // "@handle" style usernames.
  [/(^|\s)@[\w.-]{2,}/g, '$1[user]'],
];

export const redactText = (input: string, maxLength = 500): string => {
  let out = input;
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  return out.length > maxLength ? `${out.slice(0, maxLength - 1)}…` : out;
};
