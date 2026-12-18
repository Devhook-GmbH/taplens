import { describe, expect, it } from 'vitest';
import {
  addCustomArchetype,
  CustomArchetypeSchema,
  customNameKey,
  MAX_CUSTOM_ARCHETYPES,
  parseCustomArchetypes,
  removeCustomArchetype,
  renameCustomArchetype,
} from '../domain/custom-archetypes.ts';
import { telemetryEventsFor } from '../domain/telemetry-events.ts';
import type { Match } from '../schemas/match.ts';
import {
  commanderDeckName,
  customArchetypeFormat,
  isCustomArchetype,
  isLocalArchetype,
  MAX_CUSTOM_ARCHETYPE_NAME,
  normalizeCustomName,
  OTHER_ARCHETYPE_ID,
} from '../schemas/other-archetype.ts';

/* ADR-0045: deck names the player types for unlisted opponents stay on the device. */

const catalogue = [
  {
    id: 'commander-sultai-tasigur-the-golden-fang',
    name: 'Sultai Tasigur, the Golden Fang',
    format: 'commander' as const,
  },
  { id: 'pauper-dimir-control', name: 'Dimir Control', format: 'pauper' as const },
];
let n = 0;
const deps = { catalogue, randomId: () => `r${String(++n).padStart(7, '0')}` };

describe('custom deck names (ADR-0045)', () => {
  it('normalises what the player typed: no control characters, one space, bounded', () => {
    expect(normalizeCustomName('  Mono\u0000-Black\t\n  Pox ​ ')).toBe('Mono -Black Pox');
    expect(normalizeCustomName('   ')).toBe('');
    expect([...normalizeCustomName('é'.repeat(200))]).toHaveLength(MAX_CUSTOM_ARCHETYPE_NAME);
    expect(normalizeCustomName('ＡＢＣ')).toBe('ABC'); // NFKC: full-width letters fold
  });

  it('adds a name with an id that carries no text, in the match format', () => {
    const result = addCustomArchetype([], { name: '  Jund Lands ', format: 'legacy' }, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.archetype).toMatchObject({ name: 'Jund Lands', format: 'legacy' });
    expect(result.archetype.id).toMatch(/^custom:legacy:[a-z0-9]+$/);
    expect(result.archetype.id).not.toMatch(/jund|lands/i);
    expect(result.list).toEqual([result.archetype]);
    expect(customArchetypeFormat(result.archetype.id)).toBe('legacy');
  });

  it('a name the catalogue or the list already has is that archetype: nothing is added', () => {
    const listed = addCustomArchetype([], { name: 'dimir  CONTROL', format: 'pauper' }, deps);
    expect(listed).toMatchObject({ ok: true, archetype: { id: 'pauper-dimir-control' }, list: [] });
    const first = addCustomArchetype([], { name: 'Jund Lands', format: 'legacy' }, deps);
    if (!first.ok) throw new Error('not added');
    const again = addCustomArchetype(first.list, { name: 'jund lands', format: 'legacy' }, deps);
    expect(again).toMatchObject({ ok: true, archetype: { id: first.archetype.id }, list: first.list });
    // Same name, another format: another deck.
    const other = addCustomArchetype(first.list, { name: 'Jund Lands', format: 'vintage' }, deps);
    expect(other.ok && other.list).toHaveLength(2);
  });

  it('case, spacing, accents and dash styles never make a second deck', () => {
    expect(customNameKey(' Jünd   LANDS ')).toBe(customNameKey('jund lands'));
    expect(customNameKey('Ugin–Ramp')).toBe(customNameKey('ugin-ramp'));
    expect(customNameKey('Ugin Ramp')).not.toBe(customNameKey('Ugin Tron'));
    const first = addCustomArchetype([], { name: 'Wildfire Ramp', format: 'pioneer' }, deps);
    if (!first.ok) throw new Error('not added');
    const again = addCustomArchetype(first.list, { name: ' wildfire   RÄMP', format: 'pioneer' }, deps);
    expect(again).toMatchObject({ ok: true, archetype: { id: first.archetype.id }, list: first.list });
  });

  it('refuses an empty name and a full list', () => {
    expect(addCustomArchetype([], { name: ' \u0007 ', format: 'legacy' }, deps)).toEqual({
      ok: false,
      reason: 'empty',
    });
    const full = Array.from({ length: MAX_CUSTOM_ARCHETYPES }, (_, i) => ({
      id: `custom:legacy:full${String(i).padStart(4, '0')}`,
      name: `Deck ${i}`,
      format: 'legacy' as const,
    }));
    expect(addCustomArchetype(full, { name: 'One more', format: 'legacy' }, deps)).toEqual({
      ok: false,
      reason: 'full',
    });
  });

  it('reads the stored list defensively: corrupt values and odd entries are dropped', () => {
    const good = { id: 'custom:modern:abc123', name: 'Hollow One', format: 'modern' };
    expect(parseCustomArchetypes(null)).toEqual([]);
    expect(parseCustomArchetypes('x')).toEqual([]);
    expect(
      parseCustomArchetypes([
        good,
        { ...good, id: 'modern-hollow-one' }, // a catalogue-shaped id is not a custom one
        { ...good, id: 'custom:modern:Hollow One' }, // text in the id
        { ...good, format: 'nope' },
        { ...good, extra: true },
      ]),
    ).toEqual([good]);
    expect(CustomArchetypeSchema.safeParse({ ...good, name: '' }).success).toBe(false);
  });

  it('names a commander deck as the client does: a pair by first names', () => {
    expect(commanderDeckName(['Tasigur, the Golden Fang'])).toBe('Tasigur, the Golden Fang');
    expect(commanderDeckName(["Kraum, Ludevic's Opus", 'Yoshimaru, Ever Faithful'])).toBe(
      'Kraum / Yoshimaru',
    );
    expect(commanderDeckName([])).toBe('');
  });

  it('tells device-only archetypes apart from catalogue ones', () => {
    expect(isCustomArchetype('custom:legacy:abc123')).toBe(true);
    expect(isCustomArchetype('legacy-custom')).toBe(false);
    expect(isCustomArchetype(undefined)).toBe(false);
    expect(isLocalArchetype(OTHER_ARCHETYPE_ID)).toBe(true);
    expect(isLocalArchetype('custom:legacy:abc123')).toBe(true);
    expect(isLocalArchetype('legacy-reanimator')).toBe(false);
    expect(customArchetypeFormat('legacy-reanimator')).toBeUndefined();
  });
});

describe('managing the player’s deck names', () => {
  const jund = { id: 'custom:legacy:jund0001', name: 'Jund Lands', format: 'legacy' as const };
  const pox = { id: 'custom:legacy:poxx0001', name: 'Pox', format: 'legacy' as const };
  const poxPauper = { id: 'custom:pauper:poxx0002', name: 'Mono-B Pox', format: 'pauper' as const };
  const list = [jund, pox, poxPauper];

  it('renames in place: same id, so its matches and guides keep the new name', () => {
    const result = renameCustomArchetype(list, { id: jund.id, name: '  Lands  Jund ' }, deps);
    expect(result).toEqual({
      ok: true,
      archetype: { ...jund, name: 'Lands Jund' },
      list: [{ ...jund, name: 'Lands Jund' }, pox, poxPauper],
    });
    // Its own name in another case is fine.
    expect(renameCustomArchetype(list, { id: jund.id, name: 'JUND LANDS' }, deps)).toMatchObject({
      ok: true,
      archetype: { name: 'JUND LANDS' },
    });
  });

  it('never renames into a duplicate of the same format, catalogue included', () => {
    expect(renameCustomArchetype(list, { id: jund.id, name: 'pox' }, deps)).toEqual({
      ok: false,
      reason: 'taken',
    });
    // Another format's name is another deck.
    expect(renameCustomArchetype(list, { id: pox.id, name: 'Mono-B Pox' }, deps).ok).toBe(true);
    const dimir = { id: 'custom:pauper:dimi0001', name: 'Dimir Tempo', format: 'pauper' as const };
    expect(renameCustomArchetype([dimir], { id: dimir.id, name: 'Dimir Contröl' }, deps)).toEqual({
      ok: false,
      reason: 'taken',
    });
  });

  it('refuses an empty name or an unknown id', () => {
    expect(renameCustomArchetype(list, { id: jund.id, name: ' \u200b ' }, deps)).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(renameCustomArchetype(list, { id: 'custom:legacy:gone0001', name: 'X' }, deps)).toEqual({
      ok: false,
      reason: 'missing',
    });
  });

  it('removes one name and only that one', () => {
    expect(removeCustomArchetype(list, pox.id)).toEqual([jund, poxPauper]);
    expect(removeCustomArchetype(list, 'custom:legacy:gone0001')).toEqual(list);
  });
});

describe('telemetry never carries a custom deck name (privacy contract)', () => {
  const match: Match = {
    id: '00000000-0000-4000-8000-000000000001',
    startedAt: '2026-12-13T21:00:00.000Z',
    format: 'legacy',
    opponentArchetypeId: 'custom:legacy:abc123',
    games: [
      { number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: [] },
      { number: 2, onThePlay: true, result: 'win', opponentCardsSeen: [] },
    ],
    result: 'loss',
  };
  it('sends nothing when either side is a custom or "Other" archetype', () => {
    expect(telemetryEventsFor(match, { archetypeId: 'legacy-reanimator' }, undefined)).toEqual([]);
    const listed = { ...match, opponentArchetypeId: 'legacy-delver' };
    expect(telemetryEventsFor(listed, { archetypeId: 'custom:legacy:abc123' }, undefined)).toEqual([]);
    expect(telemetryEventsFor(listed, { archetypeId: OTHER_ARCHETYPE_ID }, undefined)).toEqual([]);
    expect(telemetryEventsFor(listed, { archetypeId: 'legacy-reanimator' }, undefined)).toHaveLength(1);
  });
});
