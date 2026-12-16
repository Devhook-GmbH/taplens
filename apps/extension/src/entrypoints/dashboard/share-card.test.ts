import type { CardEntry } from '@taplens/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CARD_HEIGHT,
  CARD_SCALE,
  CARD_WIDTH,
  canCopyImage,
  copyImage,
  ellipsize,
  type Measure,
  paintShareCard,
  readPalette,
  renderShareCard,
  type ShareCardInput,
  type ShareOp,
  type SharePalette,
  shareCardLayout,
} from './share-card';

const palette: SharePalette = {
  background: 'bg',
  panel: 'panel',
  text: 'text',
  muted: 'muted',
  accent: 'accent',
  line: 'line',
  fontDisplay: 'Display',
  fontSans: 'Sans',
  fontMono: 'Mono',
};
/** Every character is half as wide as the font size (enough to exercise truncation). */
const measure: Measure = (text, font) => text.length * (Number(font.match(/(\d+)px/)?.[1]) / 2);
const cards = (n: number, prefix = 'Card'): CardEntry[] =>
  Array.from({ length: n }, (_, i) => ({ name: `${prefix} ${i + 1}`, count: (i % 4) + 1 }));
const input = (overrides: Partial<ShareCardInput> = {}): ShareCardInput => ({
  deckName: 'Burn',
  format: 'Modern',
  stats: [
    { label: 'Record', value: '5–0' },
    { label: 'Win rate', value: '100%' },
    { label: 'On the play', value: '100%' },
    { label: 'On the draw', value: '80%' },
  ],
  mainTitle: 'Main deck (60)',
  main: cards(20),
  sideTitle: 'Sideboard (15)',
  side: cards(6, 'Side'),
  more: (n) => `+${n} more`,
  credit: 'Example S.r.l. · company.example.test',
  ...overrides,
});
const texts = (ops: readonly ShareOp[]) => ops.flatMap((op) => (op.kind === 'text' ? [op.text] : []));
const inBounds = (op: ShareOp) =>
  op.kind === 'text' ? op.x >= 0 && op.x <= CARD_WIDTH && op.y > 0 && op.y < CARD_HEIGHT : true;

describe('share card layout', () => {
  it('draws the deck name, format, stats, the whole list and the credit inside the card', () => {
    const ops = shareCardLayout(input(), palette, measure);
    const all = texts(ops);
    expect(all).toEqual(
      expect.arrayContaining(['Burn', 'Modern', 'RECORD', '5–0', 'WIN RATE', '100%', '80%']),
    );
    expect(all).toEqual(expect.arrayContaining(['Main deck (60)', 'Card 20', 'Sideboard (15)', 'Side 6']));
    expect(all).toEqual(expect.arrayContaining(['TapLens', 'Example S.r.l. · company.example.test']));
    expect(all.some((t) => t.includes('more'))).toBe(false);
    expect(ops.every(inBounds)).toBe(true);
    expect(ops.filter((op) => op.kind === 'lens')).toHaveLength(1);
    // Colours are named tokens of the palette, never literals.
    for (const op of ops) if (op.kind !== 'lens') expect(Object.keys(palette)).toContain(op.fill);
  });

  it('counts the cards that do not fit (a 100-card singleton list) instead of overflowing', () => {
    const ops = shareCardLayout(input({ main: cards(99), side: [] }), palette, measure);
    const more = texts(ops).find((t) => t.endsWith('more'));
    const shownCards = texts(ops).filter((t) => /^Card \d+$/.test(t)).length;
    expect(more).toBe(`+${99 - shownCards} more`);
    expect(ops.every(inBounds)).toBe(true);
    expect(texts(ops)).not.toContain('Sideboard (15)');
  });

  it('never leaves a section title alone at the bottom of a column', () => {
    // 11 main cards + title fill exactly the first column but one slot (12 rows per column).
    const ops = shareCardLayout(input({ main: cards(10), side: cards(2, 'Side') }), palette, measure);
    const title = ops.find((op) => op.kind === 'text' && op.text === 'Sideboard (15)');
    const first = ops.find((op) => op.kind === 'text' && op.text === 'Side 1');
    expect(title && first && title.kind === 'text' && first.kind === 'text' && first.x - title.x).toBe(32);
  });

  it('shortens what is too long with an ellipsis', () => {
    expect(ellipsize('Short', 1000, '400 16px Sans', measure)).toBe('Short');
    const cut = ellipsize('A very long deck name indeed', 80, '400 16px Sans', measure);
    expect(cut.endsWith('…')).toBe(true);
    expect(measure(cut, '400 16px Sans')).toBeLessThanOrEqual(80);
    const ops = shareCardLayout(input({ deckName: 'x'.repeat(300) }), palette, measure);
    expect(texts(ops)[0]?.endsWith('…')).toBe(true);
  });
});

/** A recording 2D context: enough of the API for painting. */
const fakeContext = () => {
  const calls: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    lineWidth: 1,
    scale: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn((...args: number[]) => calls.push(`rect ${args.join(',')}`)),
    fill: vi.fn(function (this: { fillStyle: string }) {
      calls.push(`fill ${ctx.fillStyle}`);
    }),
    stroke: vi.fn(() => calls.push(`stroke ${ctx.strokeStyle}`)),
    arc: vi.fn(),
    fillText: vi.fn((text: string) =>
      calls.push(`text ${ctx.fillStyle} ${ctx.font} ${ctx.textAlign} ${text}`),
    ),
    measureText: vi.fn((text: string) => ({ width: measure(text, ctx.font) })),
  };
  return { ctx, calls };
};

describe('share card painting', () => {
  afterEach(() => vi.restoreAllMocks());

  it('paints rectangles, text and the TapLens mark with the palette colours', () => {
    const { ctx, calls } = fakeContext();
    paintShareCard(
      ctx as unknown as CanvasRenderingContext2D,
      shareCardLayout(input(), palette, measure),
      palette,
    );
    expect(calls[0]).toBe(`rect 0,0,${CARD_WIDTH},${CARD_HEIGHT},0`);
    expect(calls[1]).toBe('fill bg');
    expect(calls).toContain('text text 700 46px Display left Burn');
    expect(calls).toContain('text muted 600 16px Sans right Example S.r.l. · company.example.test');
    expect(calls).toContain('stroke accent');
    expect(ctx.arc).toHaveBeenCalledTimes(2);
  });

  it('renders a crisp PNG on an offscreen canvas', async () => {
    const { ctx } = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      done: BlobCallback,
      type?: string,
    ) {
      expect([this.width, this.height, type]).toEqual([
        CARD_WIDTH * CARD_SCALE,
        CARD_HEIGHT * CARD_SCALE,
        'image/png',
      ]);
      done(new Blob(['png'], { type: 'image/png' }));
    });
    const blob = await renderShareCard(input(), palette);
    expect(blob.type).toBe('image/png');
    expect(ctx.scale).toHaveBeenCalledWith(CARD_SCALE, CARD_SCALE);
    expect(toBlob).toHaveBeenCalled();
  });

  it('fails cleanly without a 2D context or an image', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(renderShareCard(input(), palette)).rejects.toThrow('canvas unavailable');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext().ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done: BlobCallback) => done(null));
    await expect(renderShareCard(input(), palette)).rejects.toThrow('no image');
  });

  it('reads the active theme tokens, with CSS keywords where one is missing', () => {
    document.documentElement.style.setProperty('--color-ink-950', 'rgb(1, 2, 3)');
    const read = readPalette();
    expect(read.background).toBe('rgb(1, 2, 3)');
    expect(read.accent).toBe('white');
    expect(read.fontMono).toBe('monospace');
    document.documentElement.style.removeProperty('--color-ink-950');
  });

  it('copies only where the clipboard takes images, as a PNG item', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    expect(canCopyImage()).toBe(false);
    const items: unknown[] = [];
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(readonly data: Record<string, Blob>) {}
      },
    );
    vi.stubGlobal('navigator', { clipboard: { write: async (list: unknown[]) => void items.push(...list) } });
    expect(canCopyImage()).toBe(true);
    const png = new Blob(['png'], { type: 'image/png' });
    await copyImage(png);
    expect(items).toEqual([{ data: { 'image/png': png } }]);
    vi.unstubAllGlobals();
  });
});
