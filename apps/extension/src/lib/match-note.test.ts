import { MAX_MATCH_NOTE_LENGTH, MatchSchema } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { normalizeMatchNote } from './match-note';

describe('normalizeMatchNote', () => {
  it('keeps one tidy line', () => {
    expect(normalizeMatchNote('  Kept a 1-lander,\n\tpunished  ')).toBe('Kept a 1-lander, punished');
    expect(normalizeMatchNote('a\u0000b\u007fc')).toBe('a b c');
  });

  it('removes the note when nothing is left, or when it is not text', () => {
    expect(normalizeMatchNote('   \n ')).toBeUndefined();
    expect(normalizeMatchNote(42)).toBeUndefined();
    expect(normalizeMatchNote(undefined)).toBeUndefined();
  });

  it('caps the length so the stored match always validates', () => {
    const note = normalizeMatchNote(`${'x'.repeat(MAX_MATCH_NOTE_LENGTH - 1)} ${'y'.repeat(50)}`);
    expect(note).toHaveLength(MAX_MATCH_NOTE_LENGTH - 1);
    const stored = {
      id: '00000000-0000-4000-8000-000000000001',
      startedAt: '2026-12-16T10:00:00.000Z',
      format: 'modern',
      games: [],
      note,
    };
    expect(MatchSchema.safeParse(stored).success).toBe(true);
  });
});
