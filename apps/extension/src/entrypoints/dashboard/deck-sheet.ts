import {
  type CardEntry,
  currentList,
  type Deck,
  deckSize,
  formatDisplayName,
  type MatchupPlan,
  matchupPlan,
} from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import type { PdfBlock, PdfCellLine, PdfListItem, PdfOptions } from '@taplens/shared/pdf';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

/** A list column holds at least this many cards before the list is split over more columns. */
const MIN_PER_COLUMN = 14;

/** `entries` in at most `n` balanced columns, the heading on top of the first. */
const split = (heading: string, entries: readonly CardEntry[], n: number): PdfListItem[][] => {
  const per = Math.max(MIN_PER_COLUMN, Math.ceil(entries.length / n));
  const columns: PdfListItem[][] = [];
  for (let i = 0; i === 0 || i < entries.length; i += per)
    columns.push(entries.slice(i, i + per).map(({ name, count }) => ({ kind: 'card', name, count })));
  (columns[0] as PdfListItem[]).unshift({ kind: 'heading', text: heading });
  return columns;
};

export interface SheetContext {
  readonly archetypeName: (id: string) => string;
  readonly date: string;
  /** Who publishes TapLens, as the footer credits it ("by …"). */
  readonly publisher: string;
}

/**
 * The deck sheet for a tournament (ADR-0036): page 1 the decklist (main deck in two columns, the
 * sideboard in the third; three columns without a sideboard), page 2 the sideboard guide as a table,
 * one row per matchup of the deck in its format. The TapLens mark heads every page, the publisher
 * credit closes it.
 */
export const deckSheet = (
  deck: Deck,
  plans: readonly MatchupPlan[],
  s: Strings,
  ctx: SheetContext,
): { blocks: PdfBlock[]; options: PdfOptions } => {
  const main = currentList(deck);
  const format = formatDisplayName(deck.format);
  const mainHeading = interpolate(s.pdfMain, { n: String(deckSize(main)) });
  const columns =
    deck.sideboard.length > 0
      ? [
          ...split(mainHeading, main, 2),
          split(interpolate(s.pdfSide, { n: String(deckSize(deck.sideboard)) }), deck.sideboard, 1)[0] ?? [],
        ]
      : split(mainHeading, main, 3);

  const signed = (sign: string, entries: readonly CardEntry[]): PdfCellLine[] =>
    entries.map((e) => ({ text: `${sign}${e.count} ${e.name}` }));
  const rows = [...plans]
    .map((p) => ({ p, name: ctx.archetypeName(p.archetypeId) }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ p, name }): PdfCellLine[][] => {
      const plan = matchupPlan(p) ?? { in: [], out: [] };
      return [
        [
          { text: name, style: 'strong' },
          { text: p.guide ? s.planSaved : s.planLearned, style: 'muted' },
        ],
        signed('+', plan.in),
        signed('-', plan.out), // ASCII: WinAnsi has no minus sign
        p.guide?.notes ? [{ text: p.guide.notes }] : [],
      ];
    });

  return {
    blocks: [
      { kind: 'title', text: deck.name },
      { kind: 'text', text: format },
      { kind: 'gap' },
      { kind: 'columns', columns },
      { kind: 'page-break' },
      { kind: 'title', text: s.pdfGuideTitle },
      { kind: 'text', text: `${deck.name} · ${format}` },
      { kind: 'gap' },
      {
        kind: 'table',
        columns: [
          { label: s.guideArchetype, weight: 1.2 },
          { label: s.guideIn, weight: 1.5 },
          { label: s.guideOut, weight: 1.5 },
          { label: s.guideNotes, weight: 1.8 },
        ],
        rows,
      },
      ...(rows.length === 0 ? [{ kind: 'gap' } as const, { kind: 'text', text: s.planEmpty } as const] : []),
    ],
    options: {
      title: deck.name,
      header: { brand: 'TapLens', caption: `${deck.name} · ${format}` },
      footer: {
        left: interpolate(s.pdfBy, { publisher: ctx.publisher }),
        right: (page, pages) =>
          interpolate(s.pdfPage, { date: ctx.date, page: String(page), pages: String(pages) }),
      },
    },
  };
};

/** The publisher's name without its legal form ("Example S.r.l." → "Example"), for the credit line. */
export const publisherName = (company: string): string =>
  company
    .trim()
    .replace(
      /[\s,]+(s\.?\s?r\.?\s?l\.?s?|s\.?\s?p\.?\s?a\.?|s\.?a\.?s\.?|ltd\.?|llc|inc\.?|gmbh|sarl|plc)$/i,
      '',
    )
    .trim() || company.trim();
