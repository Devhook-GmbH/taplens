import { type CardEntry, CardNameSchema } from '../schemas/card.ts';

/**
 * Plain-text decklist parser (pure). Accepts the formats players paste most:
 * - "4 Lightning Bolt", "4x Lightning Bolt", "Lightning Bolt" (count 1)
 * - Arena: "4 Lightning Bolt (M10) 146", with "About" / "Name …" / "Deck" / "Sideboard" / "Commander"
 * - MTGO / endstep.cc text export: a blank line or a "Sideboard" line starts the sideboard
 * - Moxfield / MTGGoldfish: set codes in brackets "[M10]", foil marks, "Sideboard (15)" headers,
 *   card-type headings ("Creatures (20)"), "// Sideboard" comment headers
 * - "SB: 2 Pyroblast" lines; comments starting with "//" or "#"
 * - metadata: "Name: …" / "Deck name: …" / "Title: …", "Format: …", or a leading comment as the title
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
  /** Deck title found in the text (Arena "Name", "Name:" header, or a leading comment). */
  readonly name?: string;
  /** Raw format label found in the text ("Format: Modern"); normalised by the caller. */
  readonly formatLabel?: string;
  /** The text had a "Commander" section (its cards count in the main deck). */
  readonly commander?: true;
}

const MAX_COUNT = 250;
const MAX_TITLE = 120;
const SECTION =
  /^(about|deck|main(?:board)?|main deck|sideboard|side|commander|companion|maybeboard)\s*(?:\(\d+\))?\s*:?$/i;
/** Card-type headings of grouped exports: they never change the section. */
const TYPE_HEADING =
  /^(?:creatures?|lands?|instants?|sorcer(?:y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|spells|other)\s*(?:\(\d+\))?\s*:?$/i;
const META = /^(name|deck ?name|title|format)\s*:\s*(.+)$/i;
const ARENA_NAME = /^name\s+(.+)$/i;
const SB_PREFIX = /^sb:\s*/i;
const LINE =
  /^(?:(\d{1,4})\s*x?\s+)?(.+?)(?:\s+\([A-Z0-9]{2,6}\)(?:\s+[\w-]+)?)?(?:\s+\[[A-Z0-9]{2,6}\])?(?:\s+\*[A-Z]\*)?$/i;

const title = (raw: string): string | undefined => {
  const text = raw.trim().slice(0, MAX_TITLE).trim();
  return text.length > 0 ? text : undefined;
};

const add = (into: Map<string, number>, name: string, count: number) =>
  into.set(name, (into.get(name) ?? 0) + count);
const toEntries = (map: Map<string, number>): CardEntry[] =>
  [...map].map(([name, count]) => ({ name, count: Math.min(count, MAX_COUNT) }));

export const parseDecklist = (text: string): ParsedDecklist => {
  const main = new Map<string, number>();
  const side = new Map<string, number>();
  const problems: DecklistProblem[] = [];
  let target: 'main' | 'side' | 'skip' | 'about' = 'main';
  let sawCards = false;
  let name: string | undefined;
  let formatLabel: string | undefined;
  let commander = false;
  /** The sideboard was started by a blank line only: a card-type heading after it means main again. */
  let implicitSide = false;

  const enter = (section: string) => {
    implicitSide = false;
    if (section === 'about') target = 'about';
    else if (section.startsWith('side') || section === 'companion') target = 'side';
    else if (section === 'maybeboard') target = 'skip';
    else {
      target = 'main';
      if (section === 'commander') commander = true;
    }
  };

  text.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const line = raw.trim();
    if (line.length === 0) {
      if (sawCards && target === 'main') {
        target = 'side'; // MTGO/endstep: blank line before the sideboard
        implicitSide = true;
      }
      return;
    }
    if (line.startsWith('//') || line.startsWith('#')) {
      const comment = line.replace(/^(?:\/\/|#)\s*/, '');
      const section = comment.match(SECTION)?.[1]?.toLowerCase();
      if (section && section !== 'about') enter(section);
      else if (TYPE_HEADING.test(comment)) {
        if (implicitSide) {
          target = 'main';
          implicitSide = false;
        }
      } else if (!sawCards && name === undefined) name = title(comment);
      return;
    }
    const section = line.match(SECTION)?.[1]?.toLowerCase();
    if (section) {
      enter(section);
      return;
    }
    if (TYPE_HEADING.test(line)) {
      if (implicitSide) {
        target = 'main'; // grouped exports: blank lines between card types
        implicitSide = false;
      }
      return;
    }
    const meta = line.match(META);
    if (meta?.[1] && meta[2]) {
      if (meta[1].toLowerCase() === 'format') formatLabel ??= title(meta[2]);
      else name ??= title(meta[2]);
      return;
    }
    if (target === 'about') {
      const arenaName = line.match(ARENA_NAME)?.[1];
      if (arenaName) name ??= title(arenaName);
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
    const card = CardNameSchema.safeParse(match[2]);
    if (!card.success || /^\d+$/.test(card.data)) {
      problems.push({ line: lineNo, code: 'name', text: line.slice(0, 120) });
      return;
    }
    if (target === 'skip') return;
    add(isSb || target === 'side' ? side : main, card.data, count);
    sawCards = true;
  });

  return {
    mainboard: toEntries(main),
    sideboard: toEntries(side),
    problems,
    ...(name === undefined ? {} : { name }),
    ...(formatLabel === undefined ? {} : { formatLabel }),
    ...(commander ? { commander: true as const } : {}),
  };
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
