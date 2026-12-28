import type { Deck } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { buildGuide, buildGuideImport } from './guide-service';

const deck: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'pauper',
  mainboard: [{ name: 'Lava Spike', count: 4 }],
  sideboard: [{ name: 'Pyroblast', count: 3 }],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const deps = {
  now: () => new Date('2026-12-13T22:00:00.000Z'),
  newId: () => '00000000-0000-4000-8000-0000000000aa',
};
const input = {
  deckId: deck.id,
  opponentArchetypeId: 'pauper-affinity',
  plan: { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
  notes: '  On the draw keep 1 more  ',
};

describe('buildGuide', () => {
  it('builds a valid guide with trimmed notes and no warnings when the plan fits the deck', () => {
    expect(buildGuide(input, deck, deps)).toEqual({
      ok: true,
      warnings: [],
      guide: {
        id: '00000000-0000-4000-8000-0000000000aa',
        deckId: deck.id,
        opponentArchetypeId: 'pauper-affinity',
        plan: { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
        notes: 'On the draw keep 1 more',
        updatedAt: '2026-12-13T22:00:00.000Z',
      },
    });
  });

  it('saves with warnings when the plan does not fit, refuses an invalid plan or a missing deck', () => {
    expect(
      buildGuide({ ...input, plan: { ...input.plan, in: [{ name: 'Pyroblast', count: 4 }] } }, deck, deps),
    ).toMatchObject({
      ok: true,
      warnings: [{ kind: 'not-in-sideboard', card: 'Pyroblast' }, { kind: 'unbalanced' }],
    });
    // The input crossed a message boundary: anything off-schema is refused.
    for (const plan of [
      { in: [{ name: 'Pyroblast', count: 0 }], out: [] },
      { in: [], out: [{ name: 'Lava Spike', count: 2, extra: true }] },
      { in: Array.from({ length: 31 }, (_, i) => ({ name: `Card ${i}`, count: 1 })), out: [] },
      'garbage',
    ])
      expect(buildGuide({ ...input, plan } as never, deck, deps)).toEqual({ ok: false, reason: 'invalid' });
    expect(buildGuide({ ...input, notes: 42 } as never, deck, deps)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(buildGuide(input, undefined, deps)).toEqual({ ok: false, reason: 'no-deck' });
    expect(buildGuide({ ...input, opponentArchetypeId: '' }, deck, deps)).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
});

describe('buildGuideImport (ADR-0066)', () => {
  const formats: Record<string, 'pauper' | 'modern'> = {
    'pauper-affinity': 'pauper',
    'pauper-burn': 'pauper',
    'custom:pauper:abc123': 'pauper',
    'modern-burn': 'modern',
  };
  let n = 0;
  const importDeps = {
    now: deps.now,
    newId: () => `00000000-0000-4000-8000-0000000000${String(++n).padStart(2, '0')}`,
    formatOf: (id: string) => formats[id],
  };
  const entry = (opponentArchetypeId: string, plan = input.plan) => ({
    opponentArchetypeId,
    plan,
    notes: ' x ',
  });
  const run = (guides: unknown[], d: typeof deck | undefined = deck, deckId = deck.id) =>
    buildGuideImport({ deckId, guides } as never, d, importDeps);

  it("builds every guide for the deck named, its own format's archetypes and custom names", () => {
    const result = run([entry('pauper-affinity'), entry('custom:pauper:abc123', { in: [], out: [] })]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.guides.map((g) => [g.deckId, g.opponentArchetypeId, g.notes])).toEqual([
      [deck.id, 'pauper-affinity', 'x'],
      [deck.id, 'custom:pauper:abc123', 'x'],
    ]);
  });

  it('never writes on another deck, nor for an empty or oversized import', () => {
    expect(
      buildGuideImport({ deckId: deck.id, guides: [entry('pauper-affinity')] }, undefined, importDeps),
    ).toEqual({
      ok: false,
      reason: 'no-deck',
    });
    expect(run([entry('pauper-affinity')], deck, '00000000-0000-4000-8000-0000000000d9')).toEqual({
      ok: false,
      reason: 'no-deck',
    });
    expect(buildGuideImport(null as never, deck, importDeps)).toEqual({ ok: false, reason: 'no-deck' });
    expect(run([])).toEqual({ ok: false, reason: 'invalid' });
    expect(buildGuideImport({ deckId: deck.id, guides: 'x' } as never, deck, importDeps)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(run(Array.from({ length: 41 }, () => entry('pauper-affinity')))).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('refuses another format, unknown ids, "Other" and the same opponent twice', () => {
    for (const guides of [
      [entry('modern-burn')],
      [entry('pauper-unknown')],
      [entry('other')],
      [{ ...entry('pauper-affinity'), opponentArchetypeId: 3 }],
      [entry('pauper-affinity'), entry('pauper-affinity')],
    ])
      expect(run(guides)).toEqual({ ok: false, reason: 'archetype' });
    expect(
      buildGuideImport(
        { deckId: deck.id, guides: [entry('modern-burn')] },
        { ...deck, format: 'other' },
        importDeps,
      ).ok,
    ).toBe(true);
  });

  it("refuses cards that are not the deck's own on that side, too many copies or repeated names", () => {
    for (const plan of [
      { in: [{ name: 'Lava Spike', count: 1 }], out: [] },
      { in: [{ name: 'Pyroblast', count: 4 }], out: [] },
      { in: [], out: [{ name: 'Pyroblast', count: 1 }] },
      { in: [], out: [{ name: 'lava spike', count: 1 }] },
      {
        in: [
          { name: 'Pyroblast', count: 1 },
          { name: 'Pyroblast', count: 1 },
        ],
        out: [],
      },
    ])
      expect(run([entry('pauper-affinity', plan)])).toEqual({ ok: false, reason: 'cards' });
    expect(run([entry('pauper-affinity', { in: 'x' } as never)])).toEqual({ ok: false, reason: 'invalid' });
  });
});
