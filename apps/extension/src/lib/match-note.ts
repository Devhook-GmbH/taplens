import { MAX_MATCH_NOTE_LENGTH } from '@taplens/shared';

/**
 * The note as stored: one line, control characters dropped, spaces collapsed, at most
 * MAX_MATCH_NOTE_LENGTH characters. An empty result removes the note.
 */
export const normalizeMatchNote = (text: unknown): string | undefined => {
  if (typeof text !== 'string') return undefined;
  const note = text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this drops.
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MATCH_NOTE_LENGTH)
    .trim();
  return note.length > 0 ? note : undefined;
};
