import type { Deck, MatchupPlan } from '@taplens/shared';
import type { PdfBlock } from '@taplens/shared/pdf';
import { PUBLISHER_MARK } from '@taplens/ui';
import { describe, expect, it } from 'vitest';
import { extensionMessages } from '../../locales';
import { deckSheet } from './deck-sheet';

const s = extensionMessages.en.dashboard;
const TS = '2026-12-01T00:00:00.000Z';
const deck: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'modern',
  mainboard: Array.from({ length: 20 }, (_, i) => ({ name: `Card ${String(i).padStart(2, '0')}`, count: 3 })),
  sideboard: [{ name: 'Kor Firewalker', count: 3 }],
  createdAt: TS,
  updatedAt: TS,
};
const plans: MatchupPlan[] = [
  {
    archetypeId: 'modern-tron',
    guide: null,
    learned: {
      matches: 1,
      at: '2026-12-12T10:00:00.000Z',
      in: [{ name: 'Kor Firewalker', count: 1, matches: 1 }],
      out: [{ name: 'Card 00', count: 1, matches: 1 }],
    },
  },
  {
    archetypeId: 'modern-burn',
    guide: {
      id: '00000000-0000-4000-8000-0000000000aa',
      deckId: deck.id,
      opponentArchetypeId: 'modern-burn',
      plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Card 01', count: 2 }] },
      notes: 'Watch out for Skullcrack',
      updatedAt: TS,
    },
    learned: null,
  },
];
const names: Record<string, string> = { 'modern-burn': 'Burn', 'modern-tron': 'Tron' };
const ctx = {
  archetypeName: (id: string) => names[id] ?? id,
  date: '13 December 2026',
  publisher: { name: 'Example S.r.l.', url: 'https://company.example.test', mark: PUBLISHER_MARK },
};

const only = <K extends PdfBlock['kind']>(blocks: PdfBlock[], kind: K) =>
  blocks.filter((b): b is Extract<PdfBlock, { kind: K }> => b.kind === kind);

describe('deckSheet (the tournament PDF, ADR-0036)', () => {
  it('page 1: the decklist, main deck balanced over two columns, the sideboard in the third', () => {
    const { blocks } = deckSheet(deck, plans, s, ctx);
    const breakAt = blocks.findIndex((b) => b.kind === 'page-break');
    expect(blocks.slice(0, 2)).toEqual([
      { kind: 'title', text: 'Mono Red' },
      { kind: 'text', text: 'Modern' },
    ]);
    const [columns] = only(blocks.slice(0, breakAt), 'columns');
    expect(columns?.columns).toHaveLength(3);
    const [left, middle, right] = columns?.columns ?? [];
    expect(left?.[0]).toEqual({ kind: 'heading', text: 'Main deck (60)' });
    expect(left).toHaveLength(15); // heading + 14 (at least 14 a column before splitting)
    expect(middle).toHaveLength(6);
    expect(right).toEqual([
      { kind: 'heading', text: 'Sideboard (3)' },
      { kind: 'card', name: 'Kor Firewalker', count: 3 },
    ]);
  });

  it('page 2 after an explicit break: one table row per matchup, by archetype name, saved or learnt', () => {
    const { blocks } = deckSheet(deck, plans, s, ctx);
    const breakAt = blocks.findIndex((b) => b.kind === 'page-break');
    expect(breakAt).toBeGreaterThan(0);
    expect(blocks[breakAt + 1]).toEqual({ kind: 'title', text: 'Sideboard guide' });
    const [table] = only(blocks.slice(breakAt), 'table');
    expect(table?.columns.map((c) => c.label)).toEqual(['Opponent archetype', 'In', 'Out', 'Notes']);
    expect(table?.rows).toEqual([
      [
        [
          { text: 'Burn', style: 'strong' },
          { text: 'Saved', style: 'muted' },
        ],
        [{ text: '+2 Kor Firewalker' }],
        [{ text: '-2 Card 01' }],
        [{ text: 'Watch out for Skullcrack' }],
      ],
      [
        [
          { text: 'Tron', style: 'strong' },
          { text: 'From last match', style: 'muted' },
        ],
        [{ text: '+1 Kor Firewalker' }],
        [{ text: '-1 Card 00' }],
        [],
      ],
    ]);
  });

  it('without a sideboard: three main-deck columns; without plans: the table says so', () => {
    const commander = { ...deck, sideboard: [], mainboard: deck.mainboard.slice(0, 5) };
    const { blocks } = deckSheet(commander, [], s, ctx);
    const [columns] = only(blocks, 'columns');
    expect(columns?.columns).toHaveLength(1); // a short list stays in one column
    expect(only(blocks, 'table')[0]?.rows).toEqual([]);
    expect(blocks.at(-1)).toEqual({ kind: 'text', text: s.planEmpty });
    const long = {
      ...deck,
      sideboard: [],
      mainboard: Array.from({ length: 99 }, (_, i) => ({ name: `Single ${i}`, count: 1 })),
    };
    expect(only(deckSheet(long, [], s, ctx).blocks, 'columns')[0]?.columns).toHaveLength(3);
  });

  it('brands every page: the mark and name in the header, the publisher credit and page in the footer', () => {
    const { options } = deckSheet(deck, plans, s, ctx);
    expect(options.title).toBe('Mono Red');
    expect(options.header).toEqual({ brand: 'TapLens', caption: 'Mono Red · Modern' });
    // The publisher's full name (configuration), its mark, a link to its site (ADR-0037).
    expect(options.footer?.credit).toEqual({
      prefix: 'Built by',
      name: 'Example S.r.l.',
      url: 'https://company.example.test',
      mark: PUBLISHER_MARK,
    });
    expect(options.footer?.right?.(2, 2)).toBe('13 December 2026 · Page 2 of 2');
  });
});
