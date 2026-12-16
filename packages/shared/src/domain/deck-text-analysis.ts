import { detectFormat, type FormatSource, normalizeFormatName } from '../metagame/format-detection.ts';
import { deckSize } from '../schemas/deck.ts';
import type { FormatName } from '../schemas/formats.ts';
import { parseDecklist } from './decklist.ts';

/**
 * What a pasted decklist says about itself, before it is saved (smart import): its title, the size of
 * each section and the likely format, with the formats still consistent with its cards so the player
 * can override with one tap. Pure; the legality table comes from the catalogue in use.
 */
export interface DeckTextAnalysis {
  readonly name?: string;
  readonly mainboard: number;
  readonly sideboard: number;
  /** Lines the parser could not read (the import will list them). */
  readonly problems: number;
  /** 'other' when nothing points to a format. */
  readonly format: FormatName;
  readonly source: DeckTextFormatSource;
  /** Up to MAX_CANDIDATES formats consistent with the list, the detected one first. */
  readonly candidates: readonly FormatName[];
}

/** 'header' = the text names its format ("Format: Modern"); null = no evidence. */
export type DeckTextFormatSource =
  | Extract<FormatSource, 'deck-size' | 'legality' | 'archetype'>
  | 'header'
  | null;

const fromEvidence = (source: FormatSource | null): DeckTextFormatSource =>
  source === 'deck-size' || source === 'legality' || source === 'archetype' ? source : null;

export const MAX_CANDIDATES = 4;

export const analyzeDecklist = (
  text: string,
  legality: Readonly<Record<string, number>>,
): DeckTextAnalysis => {
  const parsed = parseDecklist(text);
  const main = deckSize(parsed.mainboard);
  const header = normalizeFormatName(parsed.formatLabel);
  const detection =
    main === 0
      ? { format: 'other' as const, source: null, candidates: [] }
      : detectFormat({
          // A "Commander" section is a singleton deck even when the pasted list is incomplete.
          deckSize: parsed.commander ? Math.max(main, 100) : main,
          cards: [...parsed.mainboard, ...parsed.sideboard].map((e) => e.name),
          legality,
        });
  const format = header ?? detection.format;
  const source: DeckTextFormatSource = header ? 'header' : fromEvidence(detection.source);
  return {
    ...(parsed.name === undefined ? {} : { name: parsed.name }),
    mainboard: main,
    sideboard: deckSize(parsed.sideboard),
    problems: parsed.problems.length,
    format,
    source,
    candidates: [format, ...detection.candidates.filter((f) => f !== format)].slice(0, MAX_CANDIDATES),
  };
};
