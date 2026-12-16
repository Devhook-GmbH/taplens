import type { CardEntry } from '@taplens/shared';

/*
 * The shareable deck card (PNG): deck name, format, record, win rate, play/draw split, its list and a
 * discreet TapLens + publisher credit. Drawn on an offscreen <canvas> on this device: no library, no
 * network, nothing stored. Loaded only when the player asks for it (separate chunk, bundle budget).
 * Layout is a pure function of its input and a text measurer (unit-tested); painting is a thin loop.
 */

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 675;
/** Pixel density of the PNG: crisp on high-density screens once scaled down by Discord or X. */
export const CARD_SCALE = 2;

/** Colours and fonts of the active theme (design tokens read from CSS variables). */
export interface SharePalette {
  readonly background: string;
  readonly panel: string;
  readonly text: string;
  readonly muted: string;
  readonly accent: string;
  readonly line: string;
  readonly fontDisplay: string;
  readonly fontSans: string;
  readonly fontMono: string;
}

export interface ShareCardInput {
  readonly deckName: string;
  readonly format: string;
  readonly stats: readonly { readonly label: string; readonly value: string }[];
  readonly mainTitle: string;
  readonly main: readonly CardEntry[];
  readonly sideTitle: string;
  readonly side: readonly CardEntry[];
  /** "+{n} more" for the cards that do not fit. */
  readonly more: (n: number) => string;
  /** "Devhook S.r.l. · devhook.it", from configuration. */
  readonly credit: string;
}

export type ShareOp =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly r: number;
      readonly fill: keyof SharePalette;
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly font: string;
      readonly fill: keyof SharePalette;
      readonly align?: 'left' | 'right';
    }
  | { readonly kind: 'lens'; readonly x: number; readonly y: number; readonly size: number };

/** Width of `text` drawn with `font` (canvas measureText in production). */
export type Measure = (text: string, font: string) => number;

const PAD = 56;
const LIST_TOP = 334;
const LIST_BOTTOM = 604;
const ROW = 23;
const COLUMNS = 4;
const COLUMN_GAP = 24;

/** `text` shortened with an ellipsis to fit `width`. */
export const ellipsize = (text: string, width: number, font: string, measure: Measure): string => {
  if (measure(text, font) <= width) return text;
  let end = text.length;
  while (end > 1 && measure(`${text.slice(0, end).trimEnd()}…`, font) > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
};

/** Everything to paint, in order, in card units (CARD_WIDTH × CARD_HEIGHT). */
export const shareCardLayout = (
  input: ShareCardInput,
  palette: SharePalette,
  measure: Measure,
): ShareOp[] => {
  const font = (weight: number, size: number, family: string) => `${weight} ${size}px ${family}`;
  const inner = CARD_WIDTH - 2 * PAD;
  const ops: ShareOp[] = [
    { kind: 'rect', x: 0, y: 0, w: CARD_WIDTH, h: CARD_HEIGHT, r: 0, fill: 'background' },
    { kind: 'rect', x: 24, y: 24, w: CARD_WIDTH - 48, h: CARD_HEIGHT - 48, r: 28, fill: 'panel' },
  ];

  // Name and format badge.
  const nameFont = font(700, 46, palette.fontDisplay);
  ops.push({
    kind: 'text',
    x: PAD,
    y: 104,
    text: ellipsize(input.deckName, inner, nameFont, measure),
    font: nameFont,
    fill: 'text',
  });
  const badgeFont = font(600, 18, palette.fontSans);
  const badgeWidth = Math.min(measure(input.format, badgeFont) + 32, inner);
  ops.push(
    { kind: 'rect', x: PAD, y: 124, w: badgeWidth, h: 34, r: 17, fill: 'line' },
    {
      kind: 'text',
      x: PAD + 16,
      y: 148,
      text: ellipsize(input.format, badgeWidth - 32, badgeFont, measure),
      font: badgeFont,
      fill: 'accent',
    },
  );

  // Stats: label above, number below, evenly spread.
  const statWidth = inner / Math.max(input.stats.length, 1);
  const labelFont = font(600, 16, palette.fontSans);
  const valueFont = font(700, 42, palette.fontDisplay);
  input.stats.forEach((stat, i) => {
    const x = PAD + i * statWidth;
    ops.push(
      {
        kind: 'text',
        x,
        y: 216,
        text: ellipsize(stat.label.toUpperCase(), statWidth - 16, labelFont, measure),
        font: labelFont,
        fill: 'muted',
      },
      {
        kind: 'text',
        x,
        y: 266,
        text: ellipsize(stat.value, statWidth - 16, valueFont, measure),
        font: valueFont,
        fill: 'text',
      },
    );
  });
  ops.push({ kind: 'rect', x: PAD, y: 298, w: inner, h: 2, r: 1, fill: 'line' });

  // The list: section titles then "4 Name" rows, column by column; what does not fit is counted.
  type Line = { title: string } | { entry: CardEntry };
  const lines: Line[] = [
    { title: input.mainTitle },
    ...input.main.map((entry) => ({ entry })),
    ...(input.side.length > 0 ? [{ title: input.sideTitle }, ...input.side.map((entry) => ({ entry }))] : []),
  ];
  const rows = Math.floor((LIST_BOTTOM - LIST_TOP) / ROW) + 1;
  const columnWidth = (inner - (COLUMNS - 1) * COLUMN_GAP) / COLUMNS;
  const titleFont = font(700, 16, palette.fontSans);
  const countFont = font(600, 16, palette.fontMono);
  const cardFont = font(400, 16, palette.fontSans);
  const slots = rows * COLUMNS;
  // Slots first (a section title never ends a column alone), then what fits; with an overflow the
  // last slot says how many cards are left out.
  let next = 0;
  const placed = lines.map((line) => {
    if ('title' in line && next % rows === rows - 1) next++;
    return { line, slot: next++ };
  });
  const overflow = placed.some((p) => p.slot >= slots);
  const shown = placed.filter((p) => p.slot < (overflow ? slots - 1 : slots));
  for (const { line, slot } of shown) {
    const x = PAD + Math.floor(slot / rows) * (columnWidth + COLUMN_GAP);
    const y = LIST_TOP + (slot % rows) * ROW;
    if ('title' in line) {
      ops.push({
        kind: 'text',
        x,
        y,
        text: ellipsize(line.title, columnWidth, titleFont, measure),
        font: titleFont,
        fill: 'accent',
      });
    } else {
      ops.push(
        {
          kind: 'text',
          x: x + 22,
          y,
          text: String(line.entry.count),
          font: countFont,
          fill: 'text',
          align: 'right',
        },
        {
          kind: 'text',
          x: x + 32,
          y,
          text: ellipsize(line.entry.name, columnWidth - 32, cardFont, measure),
          font: cardFont,
          fill: 'text',
        },
      );
    }
  }
  const hidden = placed.slice(shown.length).filter((p) => 'entry' in p.line).length;
  if (hidden > 0) {
    const x = PAD + (COLUMNS - 1) * (columnWidth + COLUMN_GAP);
    ops.push({
      kind: 'text',
      x,
      y: LIST_TOP + (rows - 1) * ROW,
      text: input.more(hidden),
      font: titleFont,
      fill: 'muted',
    });
  }

  // Credit: the TapLens mark and name left, the publisher right.
  const footFont = font(600, 16, palette.fontSans);
  ops.push(
    { kind: 'lens', x: PAD, y: 626, size: 24 },
    { kind: 'text', x: PAD + 34, y: 644, text: 'TapLens', font: footFont, fill: 'muted' },
    {
      kind: 'text',
      x: CARD_WIDTH - PAD,
      y: 644,
      text: ellipsize(input.credit, inner / 2, footFont, measure),
      font: footFont,
      fill: 'muted',
      align: 'right',
    },
  );
  return ops;
};

/** Paints the ops (the TapLens mark: an aperture ring with an off-centre focus point, as LensIcon). */
export const paintShareCard = (
  ctx: CanvasRenderingContext2D,
  ops: readonly ShareOp[],
  palette: SharePalette,
) => {
  ctx.textBaseline = 'alphabetic';
  for (const op of ops) {
    if (op.kind === 'rect') {
      ctx.fillStyle = palette[op.fill];
      ctx.beginPath();
      ctx.roundRect(op.x, op.y, op.w, op.h, op.r);
      ctx.fill();
    } else if (op.kind === 'text') {
      ctx.fillStyle = palette[op.fill];
      ctx.font = op.font;
      ctx.textAlign = op.align ?? 'left';
      ctx.fillText(op.text, op.x, op.y);
    } else {
      const unit = op.size / 32;
      ctx.strokeStyle = palette.accent;
      ctx.fillStyle = palette.accent;
      ctx.lineWidth = 2.5 * unit;
      ctx.beginPath();
      ctx.arc(op.x + 16 * unit, op.y + 16 * unit, 11.5 * unit, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(op.x + 18.5 * unit, op.y + 13.5 * unit, 3.5 * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  }
};

/** The active theme's tokens (CSS variables on the root); CSS keywords where one is missing. */
export const readPalette = (root: Element = document.documentElement): SharePalette => {
  const style = getComputedStyle(root);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    background: token('--color-ink-950', 'black'),
    panel: token('--color-ink-900', 'black'),
    text: token('--color-ink-50', 'white'),
    muted: token('--color-ink-300', 'silver'),
    accent: token('--color-lens-400', 'white'),
    line: token('--color-ink-800', 'dimgray'),
    fontDisplay: token('--font-display', 'sans-serif'),
    fontSans: token('--font-sans', 'sans-serif'),
    fontMono: token('--font-mono', 'monospace'),
  };
};

/** The card as a PNG, drawn on an offscreen canvas. Rejects where canvas is unavailable. */
export const renderShareCard = async (
  input: ShareCardInput,
  palette: SharePalette = readPalette(),
): Promise<Blob> => {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH * CARD_SCALE;
  canvas.height = CARD_HEIGHT * CARD_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(CARD_SCALE, CARD_SCALE);
  const measure: Measure = (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  paintShareCard(ctx, shareCardLayout(input, palette, measure), palette);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no image'))), 'image/png'),
  );
};

/** Can this browser put an image on the clipboard? (Chromium; Firefox 127+.) */
export const canCopyImage = (): boolean =>
  typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';

export const copyImage = (blob: Blob): Promise<void> =>
  navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
