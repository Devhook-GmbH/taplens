import { describe, expect, it } from 'vitest';
import { buildTextPdf, markOps, type PdfMark, svgPathOps } from '../pdf/text-pdf.ts';

const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const MARK: PdfMark = { width: 10, height: 20, paths: ['M0 0L10 0L10 20Z', 'm1 1h2v2c1 1 2 2 3 3z'] };

describe('svgPathOps', () => {
  it('converts absolute commands', () => {
    expect(svgPathOps('M0 0L10 0L10 20Z')).toBe('0 0 m 10 0 l 10 20 l h');
    expect(svgPathOps('M1 2C3 4 5 6 7 8')).toBe('1 2 m 3 4 5 6 7 8 c');
  });

  it('resolves relative commands, H/V and implicit repeats', () => {
    expect(svgPathOps('m1 1h2v2c1 1 2 2 3 3z')).toBe('1 1 m 3 1 l 3 3 l 4 4 5 5 6 6 c h');
    // Pairs after a moveto are linetos; numbers may run together ("-1.5.5").
    expect(svgPathOps('M0 0 10 0 10-1.5.5')).toBe('0 0 m 10 0 l 10 -1.5 l');
    // After Z the current point is back at the subpath start.
    expect(svgPathOps('M5 5l1 0zl1 1')).toBe('5 5 m 6 5 l h 6 6 l');
  });

  it('stops at unsupported or truncated data instead of throwing', () => {
    expect(svgPathOps('M0 0Q1 1 2 2')).toBe('0 0 m');
    expect(svgPathOps('M0 0C1 1 2')).toBe('0 0 m');
    expect(svgPathOps('10 10')).toBe('');
  });
});

describe('footer credit', () => {
  it('draws the mark scaled to its height, flipped to PDF space', () => {
    const ops = markOps(MARK, 50, 40, 10);
    expect(ops).toContain('q 0.5 0 0 -0.5 50 50 cm');
    expect(ops.match(/ f$/gm)).toHaveLength(2);
  });

  it('links the mark and name to the publisher on every page', () => {
    const pdf = text(
      buildTextPdf([{ kind: 'text', text: 'one' }, { kind: 'page-break' }, { kind: 'text', text: 'two' }], {
        footer: {
          credit: { prefix: 'Built by', name: 'Example S.r.l.', url: 'https://example.test/', mark: MARK },
        },
      }),
    );
    expect(pdf).toContain('(Built by) Tj');
    expect(pdf).toContain('(Example S.r.l.) Tj');
    expect(pdf.match(/\/Subtype \/Link/g)).toHaveLength(2);
    expect(pdf).toContain('/URI (https://example.test/)');
  });

  it('never links anything but an http(s) URL', () => {
    for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'https://exa mple.test', ''])
      expect(text(buildTextPdf([], { footer: { credit: { name: 'X', url } } }))).not.toContain('/Annots');
  });

  it('keeps a plain left text when there is no credit', () => {
    const pdf = text(buildTextPdf([], { footer: { left: 'plain' } }));
    expect(pdf).toContain('(plain) Tj');
    expect(pdf).not.toContain('/Annots');
  });
});
