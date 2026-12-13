import { type CardEntry, CardNameSchema } from '../schemas/card.ts';

/**
 * Plain-text decklist parser (pure). Accepts the formats players paste most:
 * - "4 Lightning Bolt", "4x Lightning Bolt", "Lightning Bolt" (count 1)
 * - Arena: "4 Lightning Bolt (M10) 146", with "Deck" / "Sideboard" / "Commander" headers
 * - MTGO / endstep.cc text export: a blank line or a "Sideboard" line starts the sideboard
 * - "SB: 2 Pyroblast" lines; comments starting with "//" or "#"
 * Duplicates are merged; every problem is reported with its line number, nothing is guessed.
 */
export interface DecklistProblem {
  readonly line: number;
  readonly code: 'unreadable' | 'count' | 'name';
  readonly text: string;
}

export interface ParsedDecklist {
  readonly mainboard: CardEntry[];
  readonly sideboard: CardEntry[];
  readonly problems: DecklistProblem[];
}

const MAX_COUNT = 250;
const SECTION = /^(deck|main(?:board)?|sideboard|side|commander|companion|maybeboard)\s*:?$/i;
const SB_PREFIX = /^sb:\s*/i;
const LINE = /^(?:(\d{1,4})\s*x?\s+)?(.+?)(?:\s+\([A-Z0-9]{2,6}\)(?:\s+[\w-]+)?)?(?:\s+\*[A-Z]\*)?$/i;

const add = (into: Map<string, number>, name: string, count: number) =>
  into.set(name, (into.get(name) ?? 0) + count);
const toEntries = (map: Map<string, number>): CardEntry[] =>
  [...map].map(([name, count]) => ({ name, count: Math.min(count, MAX_COUNT) }));

export const parseDecklist = (text: string): ParsedDecklist => {
  const main = new Map<string, number>();
  const side = new Map<string, number>();
  const problems: DecklistProblem[] = [];
  let target: 'main' | 'side' | 'skip' = 'main';
  let sawCards = false;

  text.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const line = raw.trim();
    if (line.length === 0) {
      if (sawCards && target === 'main') target = 'side'; // MTGO/endstep: blank line before the sideboard
      return;
    }
    if (line.startsWith('//') || line.startsWith('#')) return;
    const section = line.match(SECTION)?.[1]?.toLowerCase();
    if (section) {
      target = section.startsWith('side') ? 'side' : section === 'maybeboard' ? 'skip' : 'main';
      return;
    }
    const isSb = SB_PREFIX.test(line);
    const body = line.replace(SB_PREFIX, '');
    const match = body.match(LINE);
    if (!match) {
      problems.push({ line: lineNo, code: 'unreadable', text: line.slice(0, 120) });
      return;
    }
    const count = match[1] === undefined ? 1 : Number.parseInt(match[1], 10);
    if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
      problems.push({ line: lineNo, code: 'count', text: line.slice(0, 120) });
      return;
    }
    const name = CardNameSchema.safeParse(match[2]);
    if (!name.success || /^\d+$/.test(name.data)) {
      problems.push({ line: lineNo, code: 'name', text: line.slice(0, 120) });
      return;
    }
    if (target === 'skip') return;
    add(isSb || target === 'side' ? side : main, name.data, count);
    sawCards = true;
  });

  return { mainboard: toEntries(main), sideboard: toEntries(side), problems };
};

/** Back to text (the format the parser reads), e.g. for export or editing. */
export const formatDecklist = (deck: {
  mainboard: readonly CardEntry[];
  sideboard: readonly CardEntry[];
}): string =>
  [
    ...deck.mainboard.map((e) => `${e.count} ${e.name}`),
    ...(deck.sideboard.length > 0
      ? ['', 'Sideboard', ...deck.sideboard.map((e) => `${e.count} ${e.name}`)]
      : []),
  ].join('\n');
