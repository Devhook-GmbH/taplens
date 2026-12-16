import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const css = read('./adaptive-theme.css');
const tokens = read('./tokens.css');

/**
 * WCAG 2.2 AA contrast of every theme palette in adaptive-theme.css (dark, light, endstep), checked
 * on the source so a palette edit cannot silently drop below AA. axe audits the rendered pages too.
 */
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`missing ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

type Palette = Record<string, string>;
const declarations = (body: string) =>
  [...body.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map(([, name = '', value = '']) => [
    name,
    value.trim(),
  ]);

const adaptive = declarations(block('[data-theme]'));
const pick = (side: 0 | 1): Palette =>
  Object.fromEntries(
    adaptive.map(([name, value]) => {
      const pair = /light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(value ?? '');
      if (!pair) throw new Error(`${name} is not a light-dark() pair`);
      return [name, pair[side + 1]];
    }),
  );
const PALETTES: Record<string, Palette> = {
  light: pick(0),
  dark: pick(1),
  endstep: Object.fromEntries(declarations(block('[data-theme="endstep"]'))),
};

const luminance = (hex: string) => {
  const channels = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const SURFACES = ['ink-950', 'ink-900', 'ink-850', 'ink-800'];
const TEXT = [
  'ink-50',
  'ink-100',
  'ink-200',
  'ink-300',
  'ink-400',
  'lens-300',
  'lens-400',
  'flare-300',
  'flare-400',
  'warn-400',
];
const ON_ACCENT = ['lens-300', 'lens-400', 'flare-400']; // filled buttons with ink-950 text

describe.each(Object.entries(PALETTES))('%s theme', (_, palette) => {
  const color = (name: string) => {
    const value = palette[name];
    if (!value) throw new Error(`missing --color-${name}`);
    return value;
  };

  it('defines the same tokens as the other themes', () => {
    expect(Object.keys(palette).sort()).toEqual(Object.keys(PALETTES.dark ?? {}).sort());
  });

  it.each(TEXT.flatMap((text) => SURFACES.map((surface) => [text, surface])))(
    'text %s on %s ≥ 4.5:1',
    (text, surface) => {
      expect(ratio(color(text), color(surface))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(ON_ACCENT)('ink-950 text on %s ≥ 4.5:1', (accent) => {
    expect(ratio(color('ink-950'), color(accent))).toBeGreaterThanOrEqual(4.5);
  });

  it('marks (lens-600) ≥ 3:1 on the card surface', () => {
    expect(ratio(color('lens-600'), color('ink-900'))).toBeGreaterThanOrEqual(3);
  });
});

it('the endstep theme wears the game table: charcoal surfaces, bronze border, parchment text, antique gold', () => {
  expect(PALETTES.endstep).toMatchObject({
    'ink-900': '#181510',
    'ink-800': '#221d15',
    'ink-600': '#3a3224',
    'ink-100': '#d8c9a6',
    'lens-400': '#d4a84f',
  });
});

it('the dark theme equals the tokens.css defaults (the default palette is unchanged)', () => {
  const defaults = Object.fromEntries(declarations(tokens));
  for (const [name, value] of Object.entries(PALETTES.dark ?? {})) expect(defaults[name], name).toBe(value);
});
