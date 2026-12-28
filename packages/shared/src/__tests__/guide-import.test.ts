import { describe, expect, it } from 'vitest';
import {
  type GuideImport,
  guideImportPrompt,
  importPlan,
  importStatuses,
  initialTargets,
  MAX_GUIDE_IMPORT_CHARS,
  matchOpponent,
  parseGuideImport,
  previewGuideImport,
} from '../domain/guide-import.ts';
import type { Archetype } from '../schemas/archetype.ts';
import type { Deck } from '../schemas/deck.ts';
import type { SideboardGuide } from '../schemas/guide.ts';

const TS = '2026-12-01T00:00:00.000Z';
const DECK: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'modern',
  mainboard: [
    { name: 'Lava Spike', count: 4 },
    { name: 'Rift Bolt', count: 4 },
    { name: 'Fire // Ice', count: 2 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [
    { name: 'Kor Firewalker', count: 3 },
    { name: 'Smash to Smithereens', count: 2 },
    { name: 'Path to Exile', count: 1 },
  ],
  createdAt: TS,
  updatedAt: TS,
};
const arch = (id: string, name: string, format: Archetype['format'] = 'modern'): Archetype => ({
  id,
  name,
  format,
  signature: [{ name: 'X', weight: 1 }],
});
const ARCHETYPES = [
  arch('modern-burn', 'Burn'),
  arch('modern-izzet-murktide', 'Izzet Murktide'),
  arch('modern-boros-energy', 'Boros Energy'),
  arch('modern-eldrazi-tron', 'Eldrazi Tron'),
  arch('modern-amulet-titan', 'Amulet Titan'),
  arch('custom:modern:abc123', 'Goryo Blink'),
  arch('pauper-burn', 'Burn', 'pauper'),
];
const MODERN = ARCHETYPES.filter((a) => a.format === 'modern');

const answer = (over: Partial<GuideImport['matchups'][number]> = {}) => ({
  deck: 'Mono Red',
  matchups: [
    {
      opponent: 'Burn',
      in: [{ name: 'Kor Firewalker', count: 3 }],
      out: [{ name: 'Rift Bolt', count: 3 }],
      notes: 'Race them.',
      ...over,
    },
  ],
});
const parsed = (value: unknown) => {
  const result = parseGuideImport(JSON.stringify(value));
  if (!result.ok) throw new Error(result.error.kind);
  return result.value;
};

describe('parseGuideImport', () => {
  it('reads a bare JSON answer', () => {
    const result = parseGuideImport(JSON.stringify(answer()));
    expect(result).toEqual({ ok: true, value: answer(), repaired: false });
  });

  it('finds the JSON in a ``` fence or between sentences, after a BOM', () => {
    const json = JSON.stringify(answer(), null, 2);
    for (const text of [
      `Here is your guide:\n\`\`\`json\n${json}\n\`\`\`\nGood luck!`,
      `\uFEFFSure! ${json} Let me know if you want changes.`,
      `\`\`\`\n${json}\n\`\`\``,
    ])
      expect(parseGuideImport(text)).toMatchObject({ ok: true, repaired: false });
  });

  it('keeps braces inside strings out of the bracket count', () => {
    const value = answer({ notes: 'Watch for } and { and "quotes" \\ too' });
    expect(parseGuideImport(`${JSON.stringify(value)} trailing }`)).toMatchObject({
      ok: true,
      value: { matchups: [{ notes: 'Watch for } and { and "quotes" \\ too' }] },
    });
  });

  it('takes a bare array as the matchups', () => {
    const result = parseGuideImport(JSON.stringify(answer().matchups));
    expect(result).toMatchObject({ ok: true, value: { matchups: [{ opponent: 'Burn' }] } });
  });

  it('drops unknown keys and never keeps a __proto__ key', () => {
    const text =
      '{"__proto__":{"polluted":1},"matchups":[{"opponent":"Burn","in":[],"out":[],"why":"x","__proto__":{"a":1}}]}';
    const result = parseGuideImport(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.keys(result.value.matchups[0] ?? {})).toEqual(['opponent', 'in', 'out']);
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });

  it('fixes typographic quotes and trailing commas only as a fallback, and says so', () => {
    const text = '{“matchups”: [{“opponent”: “Burn”, “in”: [], “out”: [],},],}';
    expect(parseGuideImport(text)).toMatchObject({ ok: true, repaired: true });
  });

  it('reports empty, too large, prose, truncated and malformed answers', () => {
    expect(parseGuideImport('   ')).toEqual({ ok: false, error: { kind: 'empty' } });
    expect(parseGuideImport(`{${'x'.repeat(MAX_GUIDE_IMPORT_CHARS)}}`)).toEqual({
      ok: false,
      error: { kind: 'too-large', max: MAX_GUIDE_IMPORT_CHARS },
    });
    expect(parseGuideImport('Bring in Kor Firewalker against Burn.')).toEqual({
      ok: false,
      error: { kind: 'no-json' },
    });
    expect(parseGuideImport('{"matchups": [{"opponent": "Burn", "in": [')).toEqual({
      ok: false,
      error: { kind: 'truncated' },
    });
    const bad = parseGuideImport('{\n  "matchups": [\n    {"opponent" "Burn"}\n  ]\n}');
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.error.kind).toBe('syntax');
    if (bad.error.kind !== 'syntax') return;
    expect(bad.error.line).toBe(3);
    expect(bad.error.column).toBeGreaterThan(1);
  });

  it('locates syntax errors from either engine message', () => {
    // An unclosed string: the scan finds no end, so this is reported as cut off.
    expect(parseGuideImport('{"a": "x}').ok).toBe(false);
    // A position-less message still fails cleanly.
    const result = parseGuideImport('{a}');
    expect(result).toMatchObject({ ok: false, error: { kind: 'syntax' } });
  });

  it('lists schema problems by JSON path: missing, wrong type, out of range', () => {
    const result = parseGuideImport(
      JSON.stringify({
        matchups: [
          { opponent: 'Burn', in: [{ name: 'Kor Firewalker', count: 0 }], out: 'Rift Bolt' },
          { in: [], out: [], notes: 'x'.repeat(1001) },
        ],
      }),
    );
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'schema',
        issues: [
          { path: 'matchups[0].in[0].count', problem: 'range' },
          { path: 'matchups[0].out', problem: 'type' },
          { path: 'matchups[1].opponent', problem: 'missing' },
          { path: 'matchups[1].notes', problem: 'range' },
        ],
      },
    });
    expect(parseGuideImport('{"matchups": []}')).toMatchObject({
      ok: false,
      error: { issues: [{ path: 'matchups', problem: 'range' }] },
    });
    expect(parseGuideImport('{}')).toMatchObject({
      ok: false,
      error: { issues: [{ path: 'matchups', problem: 'missing' }] },
    });
    expect(parseGuideImport('[1]')).toMatchObject({
      ok: false,
      error: { issues: [{ path: 'matchups[0]', problem: 'type' }] },
    });
  });
});

describe('matchOpponent', () => {
  it('matches a name or id exactly, spelling aside', () => {
    expect(matchOpponent('burn', MODERN)).toEqual({ kind: 'exact', id: 'modern-burn' });
    expect(matchOpponent('Boros-Energy deck', MODERN)).toEqual({ kind: 'exact', id: 'modern-boros-energy' });
    expect(matchOpponent('modern-amulet-titan', MODERN)).toEqual({
      kind: 'exact',
      id: 'modern-amulet-titan',
    });
    expect(matchOpponent('Göryo Blink', MODERN)).toEqual({ kind: 'exact', id: 'custom:modern:abc123' });
  });

  it('reads colour pairs as guild names', () => {
    expect(matchOpponent('UR Murktide', MODERN)).toEqual({ kind: 'exact', id: 'modern-izzet-murktide' });
    expect(matchOpponent('RU Murktide', MODERN)).toEqual({ kind: 'exact', id: 'modern-izzet-murktide' });
  });

  it('offers a single close match for a check, never a guess between several', () => {
    expect(matchOpponent('Amulet', MODERN)).toEqual({ kind: 'close', id: 'modern-amulet-titan' });
    expect(matchOpponent('Boros Energy Aggro', MODERN)).toEqual({ kind: 'close', id: 'modern-boros-energy' });
    expect(matchOpponent('Burn', ARCHETYPES)).toEqual({ kind: 'none' }); // two formats' Burn
    expect(matchOpponent('Eldrazi', [...MODERN, arch('modern-eldrazi-ramp', 'Eldrazi Ramp')])).toEqual({
      kind: 'none',
    });
    expect(matchOpponent('Living End', MODERN)).toEqual({ kind: 'none' });
    expect(matchOpponent('the deck', MODERN)).toEqual({ kind: 'none' });
  });
});

describe('previewGuideImport', () => {
  it("matches cards on the deck's own spelling and sides, merging repeats", () => {
    const value = parsed({
      deck: 'mono red',
      matchups: [
        {
          opponent: 'UR Murktide',
          in: [
            { name: 'kor firewalker', count: 1 },
            { name: 'Kor Firewalker', count: 1 },
            { name: 'Path to Exile', count: 1 },
          ],
          out: [
            { name: 'Fire', count: 2 },
            { name: 'Lava Spike', count: 1 },
          ],
          notes: 'Line one\nLine\u0007 two  ',
        },
      ],
    });
    const preview = previewGuideImport(value, DECK, MODERN);
    expect(preview.otherDeck).toBeNull();
    const [m] = preview.matchups;
    expect(m).toMatchObject({
      opponent: 'UR Murktide',
      match: { kind: 'exact', id: 'modern-izzet-murktide' },
      in: [
        { name: 'Kor Firewalker', count: 2, available: 3, issue: null },
        { name: 'Path to Exile', count: 1, available: 1, issue: null },
      ],
      out: [
        { name: 'Fire // Ice', count: 2, available: 2, issue: null },
        { name: 'Lava Spike', count: 1, available: 4, issue: null },
      ],
      notes: 'Line one\nLine two',
      incoming: 3,
      outgoing: 3,
      cardErrors: 0,
    });
    expect(m && importPlan(m)).toEqual({
      in: [
        { name: 'Kor Firewalker', count: 2 },
        { name: 'Path to Exile', count: 1 },
      ],
      out: [
        { name: 'Fire // Ice', count: 2 },
        { name: 'Lava Spike', count: 1 },
      ],
    });
  });

  it('flags unknown cards, the wrong side and too many copies', () => {
    const value = parsed(
      answer({
        in: [
          { name: 'Kor Firewalker', count: 4 },
          { name: 'Lava Spike', count: 1 },
          { name: 'Leyline of Sanctity', count: 2 },
        ],
        out: [
          { name: 'Smash to Smithereens', count: 1 },
          { name: 'Rift Bolt', count: 5 },
        ],
      }),
    );
    const [m] = previewGuideImport(value, DECK, MODERN).matchups;
    expect(m?.in.map((c) => [c.name, c.issue])).toEqual([
      ['Kor Firewalker', 'too-many'],
      ['Lava Spike', 'wrong-zone'],
      ['Leyline of Sanctity', 'unknown'],
    ]);
    expect(m?.out.map((c) => [c.name, c.issue])).toEqual([
      ['Smash to Smithereens', 'wrong-zone'],
      ['Rift Bolt', 'too-many'],
    ]);
    expect(m?.cardErrors).toBe(5);
  });

  it('reads the main deck as played now (current revision)', () => {
    const revised: Deck = {
      ...DECK,
      revisions: [
        {
          id: '00000000-0000-4000-8000-0000000000e1',
          added: [{ name: 'Goblin Guide', count: 4 }],
          removed: [{ name: 'Rift Bolt', count: 4 }],
          createdAt: TS,
        },
      ],
      currentRevisionId: '00000000-0000-4000-8000-0000000000e1',
    };
    const value = parsed(
      answer({
        out: [
          { name: 'Rift Bolt', count: 1 },
          { name: 'Goblin Guide', count: 2 },
        ],
      }),
    );
    const [m] = previewGuideImport(value, revised, MODERN).matchups;
    expect(m?.out.map((c) => [c.name, c.issue])).toEqual([
      ['Rift Bolt', 'unknown'],
      ['Goblin Guide', null],
    ]);
  });

  it('says when the answer names another deck, and leaves "Other" out of the archetypes', () => {
    const value = parsed({ ...answer(), deck: 'Hammer Time' });
    expect(previewGuideImport(value, DECK, MODERN).otherDeck).toBe('Hammer Time');
    const other = parsed(answer({ opponent: 'other' }));
    expect(previewGuideImport(other, DECK, [...MODERN, arch('other', 'Other')]).matchups[0]?.match).toEqual({
      kind: 'none',
    });
    expect(previewGuideImport(parsed({ matchups: answer().matchups }), DECK, MODERN).otherDeck).toBeNull();
  });
});

describe('importStatuses', () => {
  const guide = (
    archetypeId: string,
    plan = { in: [{ name: 'Kor Firewalker', count: 3 }], out: [{ name: 'Rift Bolt', count: 3 }] },
    notes = 'Race them.',
  ): SideboardGuide => ({
    id: '00000000-0000-4000-8000-0000000000aa',
    deckId: DECK.id,
    opponentArchetypeId: archetypeId,
    plan,
    notes,
    updatedAt: TS,
  });

  it('new, replace, same, needs an archetype, card errors and duplicates', () => {
    const value = parsed({
      matchups: [
        answer().matchups[0],
        { ...answer().matchups[0], opponent: 'Murktide' },
        { ...answer().matchups[0], opponent: 'Living End' },
        {
          ...answer().matchups[0],
          opponent: 'Amulet Titan',
          in: [{ name: 'Leyline of Sanctity', count: 1 }],
        },
        { ...answer().matchups[0], opponent: 'Burn' },
        { ...answer().matchups[0], opponent: 'Eldrazi Tron' },
      ],
    });
    const preview = previewGuideImport(value, DECK, MODERN);
    const targets = initialTargets(preview);
    expect(targets).toEqual([
      'modern-burn',
      'modern-izzet-murktide',
      '',
      'modern-amulet-titan',
      'modern-burn',
      'modern-eldrazi-tron',
    ]);
    const saved = [
      guide('modern-burn'),
      guide('modern-izzet-murktide', { in: [], out: [] }),
      guide('modern-eldrazi-tron', undefined, 'Other notes'),
    ];
    expect(importStatuses(preview, targets, saved)).toEqual([
      'same',
      'replace',
      'needs-archetype',
      'card-errors',
      'duplicate',
      'replace',
    ]);
    expect(importStatuses(preview, [], [])[0]).toBe('needs-archetype');
    expect(importStatuses(preview, targets, [])[0]).toBe('new');
  });
});

describe('guideImportPrompt', () => {
  it("carries the deck's list as played, its format's archetypes, the rules and the schema", () => {
    const prompt = guideImportPrompt({ ...DECK, name: 'Mono "Red"' }, ARCHETYPES, 'Italiano');
    expect(prompt).toContain('My deck: "Mono "Red"" (Modern)');
    expect(prompt).toContain('Main deck:\n4 Lava Spike\n4 Rift Bolt\n2 Fire // Ice\n20 Mountain');
    expect(prompt).toContain('Sideboard:\n3 Kor Firewalker\n2 Smash to Smithereens\n1 Path to Exile');
    expect(prompt).toContain(
      'Known Modern archetypes:\nAmulet Titan\nBoros Energy\nBurn\nEldrazi Tron\nGoryo Blink\nIzzet Murktide\n',
    );
    expect(prompt.match(/^Burn$/gm)).toHaveLength(1); // Pauper's Burn is not listed again
    expect(prompt).toContain('written in Italiano');
    expect(prompt).toContain('{"deck":"Mono \'Red\'","matchups":[{"opponent"');
    expect(prompt.endsWith('The guide:\n')).toBe(true);
  });

  it('says "(none)" for empty lists and lists every archetype for a deck of another format', () => {
    const prompt = guideImportPrompt(
      { ...DECK, format: 'other', mainboard: [], sideboard: [] },
      [],
      'English',
    );
    expect(prompt).toContain('Main deck:\n(none)');
    expect(prompt).toContain('Sideboard:\n(none)');
    expect(prompt).toContain('archetypes:\n(none)');
    const all = guideImportPrompt({ ...DECK, format: 'other' }, ARCHETYPES, 'English');
    expect(all).toContain('Izzet Murktide');
  });
});
