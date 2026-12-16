import { describe, expect, it } from 'vitest';
import { checkPlanAgainstDeck } from '../domain/guide.ts';
import { buildTextPdf, logoOps, type PdfBlock, toWinAnsi, wrap } from '../pdf/text-pdf.ts';
import { SideboardGuideSchema } from '../schemas/guide.ts';

const deck = {
  mainboard: [
    { name: 'Lava Spike', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [{ name: 'Pyroblast', count: 3 }],
};

describe('sideboard plans', () => {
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
        { title: 'Deck' },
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

  const pages = (pdf: string) => pdf.match(/\/Type \/Page /g)?.length ?? 0;
  /** The content streams, page by page. */
  const streams = (pdf: string) => [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1] ?? '');
  /** Where a text is drawn: [x, y] of its first line (`text` as written in the stream). */
  const at = (stream: string, text: string): [number, number] => {
    const line = stream.split('\n').find((l) => l.endsWith(`Td (${text}) Tj ET`)) ?? '';
    const [x, y] = line.split(' Td ')[0]?.split(' ').slice(-2).map(Number) ?? [];
    return [x ?? Number.NaN, y ?? Number.NaN];
  };
  const y = (stream: string, text: string) => at(stream, text)[1];

  it('starts a new page on an explicit break, but never leaves a blank first page', () => {
    const blocks: PdfBlock[] = [
      { kind: 'page-break' },
      { kind: 'title', text: 'Decklist' },
      { kind: 'page-break' },
      { kind: 'title', text: 'Guide' },
    ];
    const pdf = text(buildTextPdf(blocks));
    expect(pages(pdf)).toBe(2);
    const [first, second] = streams(pdf);
    expect(first).toContain('(Decklist) Tj');
    expect(first).not.toContain('(Guide) Tj');
    expect(second).toContain('(Guide) Tj');
  });

  it('draws the TapLens mark and the brand in the header, the credit and page numbers in the footer', () => {
    const pdf = text(
      buildTextPdf([{ kind: 'text', text: 'one' }, { kind: 'page-break' }, { kind: 'text', text: 'two' }], {
        header: { brand: 'TapLens', caption: 'Mono Red · Modern' },
        footer: { left: 'by Example', right: (page, total) => `Page ${page} of ${total}` },
      }),
    );
    const [first, second] = streams(pdf);
    for (const [i, stream] of [first, second].entries()) {
      expect(stream).toContain('(TapLens) Tj');
      expect(stream).toContain('(Mono Red \xb7 Modern) Tj');
      expect(stream).toContain('(by Example) Tj');
      expect(stream).toContain(`(Page ${i + 1} of 2) Tj`);
      expect(stream).toContain(logoOps(50, 770, 22));
    }
    // Content starts below the header and ends above the footer.
    expect(y(first ?? '', 'one')).toBeLessThan(760);
  });

  it('draws the mark as vectors: ring, ticks and focus point in a flipped 32-unit box', () => {
    const ops = logoOps(10, 20, 32);
    expect(ops.startsWith('q 1 0 0 -1 10 52 cm')).toBe(true);
    expect(ops).toMatch(/2\.5 w 27\.5 16 m .* c h S/); // ring r = 11.5 around (16, 16)
    expect(ops).toContain('16 4.5 m 16 9.5 l');
    expect(ops).toMatch(/22 13\.5 m .* c h f/); // focus point r = 3.5 around (18.5, 13.5)
    expect(ops.endsWith('Q')).toBe(true);
  });

  it('lays card columns side by side, counts right-aligned, and continues a long column on the next page', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({
      kind: 'card' as const,
      count: 1,
      name: `Card ${i}`,
    }));
    const pdf = text(
      buildTextPdf([
        {
          kind: 'columns',
          columns: [
            [{ kind: 'heading', text: 'Main deck (60)' }, ...many],
            [
              { kind: 'heading', text: 'Sideboard (15)' },
              { kind: 'card', count: 15, name: 'Pyroblast' },
            ],
          ],
        },
        { kind: 'text', text: 'after' },
      ]),
    );
    expect(pages(pdf)).toBe(2);
    const [first, second] = streams(pdf);
    // Both headings share the top line; the sideboard sits in the second column.
    const main = at(first ?? '', 'Main deck \\(60\\)');
    const side = at(first ?? '', 'Sideboard \\(15\\)');
    expect(main[0]).toBe(50);
    expect(side[0]).toBeGreaterThan(290);
    expect(side[1]).toBe(main[1]);
    // The count ends where the name begins (right-aligned in its gutter).
    expect(at(first ?? '', '15')[0] + 2 * 9 * 0.556 + 4).toBeCloseTo(at(first ?? '', 'Pyroblast')[0], 1);
    expect(at(first ?? '', '1')[0] + 9 * 0.556 + 4).toBeCloseTo(at(first ?? '', 'Card 0')[0], 1);
    expect(second).toContain('(Card 79) Tj');
    // The next block follows the longest column, on its page.
    expect(second).toContain('(after) Tj');
    expect(y(second ?? '', 'after')).toBeLessThan(y(second ?? '', 'Card 79'));
  });

  it('draws a table with a shaded header, wraps cells, and repeats the header on a new page', () => {
    const row = (i: number) => [
      [
        { text: `Archetype ${i}`, style: 'strong' as const },
        { text: 'Saved', style: 'muted' as const },
      ],
      [{ text: '+2 Pyroblast' }, { text: '+1 Hydroblast' }],
      [{ text: '-3 Lava Dart' }],
      [{ text: 'A long note that wraps over several lines in a narrow column of the table. '.repeat(2) }],
    ];
    const pdf = text(
      buildTextPdf([
        {
          kind: 'table',
          columns: [
            { label: 'Opponent archetype', weight: 1 },
            { label: 'In', weight: 1 },
            { label: 'Out', weight: 1 },
            { label: 'Notes', weight: 1 },
          ],
          rows: Array.from({ length: 30 }, (_, i) => row(i)),
        },
      ]),
    );
    expect(pages(pdf)).toBeGreaterThan(1);
    for (const stream of streams(pdf)) {
      expect(stream).toContain('(Opponent archetype) Tj');
      expect(stream).toMatch(/re f/);
    }
    const [first] = streams(pdf);
    expect(first).toContain('/F2 9 Tf');
    expect(first).toMatch(/0\.302 0\.341 0\.408 rg \/F1 9 Tf \S+ \S+ Td \(Saved\) Tj/);
    // The note wraps: its words go over several lines of the same cell, one lead apart.
    const note = (first ?? '')
      .split('\n')
      .filter((l) => /\((A long|[a-z ]+)[^)]*\) Tj ET$/.test(l) && l.includes('/F1 9'));
    expect(note.length).toBeGreaterThan(3);
  });
});
