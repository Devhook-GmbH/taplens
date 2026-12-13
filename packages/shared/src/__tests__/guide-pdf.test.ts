import { describe, expect, it } from 'vitest';
import { checkPlanAgainstDeck, parsePlan } from '../domain/guide.ts';
import { buildTextPdf, toWinAnsi, wrap } from '../pdf/text-pdf.ts';
import { SideboardGuideSchema } from '../schemas/guide.ts';

const deck = {
  mainboard: [
    { name: 'Lava Spike', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [{ name: 'Pyroblast', count: 3 }],
};

describe('sideboard plans', () => {
  it('parses In/Out lists with the decklist syntax and merges duplicates', () => {
    expect(parsePlan('2 Pyroblast\n1 Pyroblast', '3 Lava Spike')).toEqual({
      ok: true,
      plan: { in: [{ name: 'Pyroblast', count: 3 }], out: [{ name: 'Lava Spike', count: 3 }] },
    });
    expect(parsePlan('0 Pyroblast', '')).toMatchObject({ ok: false, side: 'in' });
    expect(parsePlan('', '999 Lava Spike')).toMatchObject({ ok: false, side: 'out' });
  });

  it('warns about cards the deck does not have and about size changes', () => {
    const plan = {
      in: [
        { name: 'Pyroblast', count: 4 },
        { name: 'Blue Elemental Blast', count: 1 },
      ],
      out: [{ name: 'Lava Spike', count: 4 }],
    };
    expect(checkPlanAgainstDeck(plan, deck)).toEqual([
      { kind: 'not-in-sideboard', card: 'Pyroblast', wanted: 4, available: 3 },
      { kind: 'not-in-sideboard', card: 'Blue Elemental Blast', wanted: 1, available: 0 },
      { kind: 'unbalanced', incoming: 5, outgoing: 4 },
    ]);
    expect(
      checkPlanAgainstDeck(
        { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
        deck,
      ),
    ).toEqual([]);
    expect(checkPlanAgainstDeck({ in: [], out: [{ name: 'Island', count: 1 }] }, deck)[0]).toMatchObject({
      kind: 'not-in-mainboard',
    });
  });

  it('validates stored guides strictly', () => {
    const guide = {
      id: '00000000-0000-4000-8000-000000000001',
      deckId: '00000000-0000-4000-8000-000000000002',
      opponentArchetypeId: 'pauper-affinity',
      plan: { in: [], out: [] },
      notes: '',
      updatedAt: '2026-12-13T22:00:00.000Z',
    };
    expect(SideboardGuideSchema.parse(guide)).toEqual(guide);
    expect(SideboardGuideSchema.safeParse({ ...guide, notes: 'x'.repeat(1001) }).success).toBe(false);
    expect(SideboardGuideSchema.safeParse({ ...guide, owner: 'me' }).success).toBe(false);
  });
});

describe('buildTextPdf', () => {
  const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);

  it('writes a well-formed PDF with a consistent cross-reference table', () => {
    const pdf = text(
      buildTextPdf(
        [
          { kind: 'title', text: 'Mono Red' },
          { kind: 'text', text: '4 Lava Spike' },
        ],
        'Deck',
      ),
    );
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
    expect(pdf.slice(startxref, startxref + 4)).toBe('xref');
    const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    for (const [i, offset] of offsets.entries())
      expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true);
    expect(pdf).toContain('(Mono Red) Tj');
    expect(pdf).toContain('/Title (Deck)');
  });

  it('paginates long documents and escapes PDF syntax characters', () => {
    const blocks = Array.from({ length: 120 }, (_, i) => ({
      kind: 'text' as const,
      text: `Line ${i} (sideboard) \\ note`,
    }));
    const pdf = text(buildTextPdf(blocks));
    expect(pdf.match(/\/Type \/Page /g)?.length).toBeGreaterThan(1);
    expect(pdf).toContain('\\(sideboard\\) \\\\ note');
  });

  it('encodes Latin text in WinAnsi and wraps long lines', () => {
    expect(toWinAnsi('Urza’s Saga – “Ñandú” 日本')).toBe('Urza\x92s Saga \x96 \x93Ñandú\x94 ??');
    const lines = wrap('word '.repeat(60), 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(wrap('x'.repeat(300), 10).every((l) => l.length <= 95)).toBe(true);
    expect(wrap('', 10)).toEqual(['']);
  });
});
