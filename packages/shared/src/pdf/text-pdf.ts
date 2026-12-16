/**
 * Minimal PDF 1.4 writer (pure, deterministic, dependency-free: a few KB instead of a 300 KB
 * library). A4 pages, the standard Helvetica fonts (no embedding), WinAnsi encoding, word wrapping,
 * pagination, explicit page breaks, card columns, tables, and a header (the TapLens mark, drawn as
 * vectors) and footer on every page. Enough for a tournament decklist and a sideboard guide.
 */
export type PdfBlock =
  | { readonly kind: 'title'; readonly text: string }
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'gap' }
  /** The next block starts a new page (ignored at the top of an empty page). */
  | { readonly kind: 'page-break' }
  /** Side-by-side columns, each continuing on the next page if it is too long. */
  | { readonly kind: 'columns'; readonly columns: readonly (readonly PdfListItem[])[] }
  | {
      readonly kind: 'table';
      readonly columns: readonly PdfTableColumn[];
      /** Rows of cells; a cell is lines, each wrapped to its column. */
      readonly rows: readonly (readonly (readonly PdfCellLine[])[])[];
    };

export type PdfListItem =
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'card'; readonly count: number; readonly name: string };

export interface PdfTableColumn {
  readonly label: string;
  /** Share of the width, relative to the other columns. */
  readonly weight: number;
}

export interface PdfCellLine {
  readonly text: string;
  readonly style?: 'strong' | 'muted';
}

export interface PdfOptions {
  /** Goes into the document information dictionary. */
  readonly title?: string;
  /** On every page: the mark and `brand` on the left, `caption` on the right. */
  readonly header?: { readonly brand: string; readonly caption?: string };
  /**
   * On every page: on the left `left`, or the publisher's `credit` (its `prefix`, its mark, its name,
   * the mark and name a link to `url`); on the right what `right` says for the page (1-based) of `pages`.
   */
  readonly footer?: {
    readonly left?: string;
    readonly credit?: PdfCredit;
    readonly right?: (page: number, pages: number) => string;
  };
}

/** A filled vector mark: SVG path data (M L H V C Z, absolute or relative) in a width × height box. */
export interface PdfMark {
  readonly width: number;
  readonly height: number;
  readonly paths: readonly string[];
}

export interface PdfCredit {
  readonly prefix?: string;
  readonly name: string;
  /** http(s) only; anything else is drawn without a link. */
  readonly url?: string;
  readonly mark?: PdfMark;
}

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 50;
const WIDTH = PAGE_W - 2 * MARGIN;
const HEADER_H = 40;
const FOOTER_H = 24;
const STYLE = {
  title: { font: 'F2', size: 18, lead: 26 },
  heading: { font: 'F2', size: 12, lead: 20 },
  text: { font: 'F1', size: 10, lead: 14 },
} as const;
const LIST = { size: 9, lead: 12, headingLead: 16 };
const CELL = { size: 9, lead: 12, pad: 5 };
const COLUMN_GAP = 18;
/** Average Helvetica glyph width ≈ 0.52 em: conservative wrapping without metric tables. */
const AVG_WIDTH = 0.52;
/** Helvetica digits are exactly 0.556 em: card counts line up on the right. */
const DIGIT_WIDTH = 0.556;

/** Colours of the design tokens (packages/ui/src/styles/tokens.css), as PDF RGB. */
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => +(Number.parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const INK = rgb('#0c0f14'); // ink-900
const MUTED = rgb('#4d5768'); // ink-500
const RULE = rgb('#c4ccd8'); // ink-200
const SHADE = rgb('#e8ecf2'); // ink-100
const LENS = rgb('#1aa86d'); // lens-600: prints well on white
const LENS_SOFT = rgb('#98d8bd'); // lens-600 at 45 % on white (the mark's ticks)

const CP1252: Readonly<Record<string, number>> = {
  '€': 0x80,
  '‚': 0x82,
  '„': 0x84,
  '…': 0x85,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '™': 0x99,
};

/** Unicode → WinAnsi single bytes (as a binary string); unsupported characters become "?". */
export const toWinAnsi = (text: string): string =>
  [...text.normalize('NFC')]
    .map((ch) => {
      const mapped = CP1252[ch];
      if (mapped !== undefined) return String.fromCharCode(mapped);
      const code = ch.codePointAt(0) ?? 63;
      return (code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff) ? ch : '?';
    })
    .join('');

const escapePdf = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
const num = (n: number) => String(+n.toFixed(2));
const textWidth = (text: string, size: number) => text.length * size * AVG_WIDTH;

export const wrap = (text: string, size: number, width = WIDTH): string[] => {
  const max = Math.max(10, Math.floor(width / (size * AVG_WIDTH)));
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (word.length > max) {
      if (line) lines.push(line);
      for (let i = 0; i < word.length; i += max) lines.push(word.slice(i, i + max));
      line = '';
      continue;
    }
    const next = line ? `${line} ${word}` : word;
    if (next.length > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
};

const textOp = (x: number, y: number, font: string, size: number, text: string, color = INK) =>
  `BT ${color} rg /${font} ${size} Tf ${num(x)} ${num(y)} Td (${escapePdf(toWinAnsi(text))}) Tj ET`;
const lineOp = (x1: number, y1: number, x2: number, y2: number, color = RULE) =>
  `${color} RG 0.6 w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`;

/** A circle as four Bézier curves. */
const circle = (cx: number, cy: number, r: number) => {
  const k = 0.5523 * r;
  return [
    `${cx + r} ${cy} m`,
    `${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c`,
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c`,
    `${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c`,
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c h`,
  ]
    .map((s) => s.replace(/-?\d+\.\d+/g, (n) => num(Number(n))))
    .join(' ');
};

/**
 * The TapLens mark (packages/ui LensIcon: aperture ring, four ticks, off-centre focus point), drawn
 * in its 32-unit SVG coordinates: the matrix scales it and flips the y axis.
 */
export const logoOps = (x: number, y: number, size: number): string => {
  const s = size / 32;
  return [
    `q ${num(s)} 0 0 ${num(-s)} ${num(x)} ${num(y + size)} cm`,
    `${LENS} RG 2.5 w ${circle(16, 16, 11.5)} S`,
    `${LENS_SOFT} RG 2 w 1 J 16 4.5 m 16 9.5 l 27.5 16 m 22.5 16 l 16 27.5 m 16 22.5 l 4.5 16 m 9.5 16 l S`,
    `${LENS} rg ${circle(18.5, 13.5, 3.5)} f`,
    'Q',
  ].join('\n');
};

const PATH_TOKEN = /[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const PATH_ARITY: Readonly<Record<string, number>> = { m: 2, l: 2, h: 1, v: 1, c: 6, z: 0 };

/**
 * SVG path data as PDF path operators, in the path's own coordinates (the caller's matrix places
 * them). Supports M L H V C Z, absolute and relative, with implicit repeats; anything else ends it.
 */
export const svgPathOps = (d: string): string => {
  const tokens = d.match(PATH_TOKEN) ?? [];
  const ops: string[] = [];
  let i = 0;
  let command = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const next = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const token = tokens[i] as string;
    if (/^[a-z]$/i.test(token)) {
      command = token;
      i++;
    } else if (!command) break;
    const lower = command.toLowerCase();
    const arity = PATH_ARITY[lower];
    if (arity === undefined) break;
    if (lower === 'z') {
      ops.push('h');
      x = startX;
      y = startY;
      continue;
    }
    if (i + arity > tokens.length) break;
    const rel = command === lower;
    const dx = rel ? x : 0;
    const dy = rel ? y : 0;
    if (lower === 'm' || lower === 'l') {
      x = next() + dx;
      y = next() + dy;
      ops.push(`${num(x)} ${num(y)} ${lower === 'm' ? 'm' : 'l'}`);
      if (lower === 'm') {
        startX = x;
        startY = y;
        command = rel ? 'l' : 'L'; // pairs after a moveto are linetos
      }
    } else if (lower === 'h') {
      x = next() + dx;
      ops.push(`${num(x)} ${num(y)} l`);
    } else if (lower === 'v') {
      y = next() + dy;
      ops.push(`${num(x)} ${num(y)} l`);
    } else {
      const points = [next() + dx, next() + dy, next() + dx, next() + dy, next() + dx, next() + dy];
      [x, y] = [points[4] as number, points[5] as number];
      ops.push(`${points.map(num).join(' ')} c`);
    }
  }
  return ops.join(' ');
};

/** A mark scaled to `size` points high, its top-left corner at (x, y + size), filled with `color`. */
export const markOps = (mark: PdfMark, x: number, y: number, size: number, color = INK): string => {
  const s = size / mark.height;
  return [
    `q ${num(s)} 0 0 ${num(-s)} ${num(x)} ${num(y + size)} cm`,
    `${color} rg`,
    ...mark.paths.map((d) => `${svgPathOps(d)} f`),
    'Q',
  ].join('\n');
};

/** A web link the PDF can carry: http(s) only, ASCII, bounded. */
const linkUrl = (url: string | undefined): string | null => {
  if (!url || url.length > 500 || !/^https?:\/\/[\x21-\x7e]+$/.test(url)) return null;
  return url;
};

/** Lays out the blocks into pages of PDF operators (header and footer excluded). */
const layout = (blocks: readonly PdfBlock[], options: PdfOptions): string[][] => {
  const top = PAGE_H - MARGIN - (options.header ? HEADER_H : 0);
  const bottom = MARGIN + (options.footer ? FOOTER_H : 0);
  const pages: string[][] = [[]];
  let at = 0; // page the cursor is on
  let y = top;
  const on = (i: number) => {
    while (pages.length <= i) pages.push([]);
    return pages[i] as string[];
  };
  const newPage = () => {
    at = pages.length;
    on(at);
    y = top;
  };

  for (const block of blocks) {
    switch (block.kind) {
      case 'gap':
        y -= 8;
        break;
      case 'page-break':
        if (on(at).length > 0) newPage();
        break;
      case 'title':
      case 'heading':
      case 'text': {
        const style = STYLE[block.kind];
        for (const line of wrap(block.text, style.size)) {
          if (y - style.lead < bottom) newPage();
          y -= style.lead;
          on(at).push(textOp(MARGIN, y, style.font, style.size, line));
        }
        break;
      }
      case 'columns': {
        const n = Math.max(1, block.columns.length);
        const width = (WIDTH - COLUMN_GAP * (n - 1)) / n;
        const gutter = 2 * LIST.size * DIGIT_WIDTH + 4;
        let endPage = at;
        let endY = y;
        block.columns.forEach((items, c) => {
          const x = MARGIN + c * (width + COLUMN_GAP);
          let page = at;
          let cy = y;
          const room = (lead: number) => {
            if (cy - lead >= bottom) return;
            page += 1;
            cy = top;
          };
          items.forEach((item, i) => {
            if (item.kind === 'heading') {
              if (i > 0) cy -= 6;
              room(LIST.headingLead);
              cy -= LIST.headingLead;
              on(page).push(textOp(x, cy, 'F2', 10, item.text));
              return;
            }
            const count = String(item.count);
            wrap(item.name, LIST.size, width - gutter).forEach((line, j) => {
              room(LIST.lead);
              cy -= LIST.lead;
              if (j === 0)
                on(page).push(
                  textOp(x + gutter - 4 - count.length * LIST.size * DIGIT_WIDTH, cy, 'F2', LIST.size, count),
                );
              on(page).push(textOp(x + gutter, cy, 'F1', LIST.size, line));
            });
          });
          // The block ends below its longest column.
          if (page > endPage || (page === endPage && cy < endY)) {
            endPage = page;
            endY = cy;
          }
        });
        at = endPage;
        y = endY;
        break;
      }
      case 'table': {
        const total = block.columns.reduce((n, c) => n + c.weight, 0) || 1;
        const widths = block.columns.map((c) => (WIDTH * c.weight) / total);
        const xs = widths.map((_, i) => MARGIN + widths.slice(0, i).reduce((n, w) => n + w, 0));
        const headH = CELL.lead + 2 * CELL.pad;
        const head = () => {
          if (y - headH < bottom) newPage();
          on(at).push(`${SHADE} rg ${MARGIN} ${num(y - headH)} ${WIDTH} ${headH} re f`);
          for (const [i, c] of block.columns.entries())
            on(at).push(textOp((xs[i] ?? 0) + CELL.pad, y - CELL.pad - 9, 'F2', CELL.size, c.label));
          y -= headH;
        };
        head();
        for (const row of block.rows) {
          const cells = widths.map((w, i) =>
            (row[i] ?? []).flatMap((l) =>
              wrap(l.text, CELL.size, w - 2 * CELL.pad).map((text) => ({ text, style: l.style })),
            ),
          );
          const height = Math.max(1, ...cells.map((c) => c.length)) * CELL.lead + 2 * CELL.pad;
          if (y - height < bottom) {
            newPage();
            head();
          }
          for (const [i, lines] of cells.entries())
            for (const [j, l] of lines.entries())
              on(at).push(
                textOp(
                  (xs[i] ?? 0) + CELL.pad,
                  y - CELL.pad - 9 - j * CELL.lead,
                  l.style === 'strong' ? 'F2' : 'F1',
                  CELL.size,
                  l.text,
                  l.style === 'muted' ? MUTED : INK,
                ),
              );
          y -= height;
          on(at).push(lineOp(MARGIN, y, MARGIN + WIDTH, y));
        }
        break;
      }
    }
  }
  return pages;
};

const CREDIT = { size: 8, mark: 9, gap: 3 } as const;

/** The footer credit's link area, the same on every page (PDF user space). */
const creditLink = (options: PdfOptions): { rect: number[]; url: string } | null => {
  const credit = options.footer?.credit;
  const url = linkUrl(credit?.url);
  if (!credit || !url) return null;
  const start = MARGIN + (credit.prefix ? textWidth(credit.prefix, CREDIT.size) + CREDIT.gap : 0);
  const end = start + (credit.mark ? CREDIT.mark + CREDIT.gap : 0) + textWidth(credit.name, CREDIT.size);
  return { rect: [start - 1, MARGIN - 3, end + 1, MARGIN + CREDIT.mark], url };
};

/** Header and footer of one page. */
const decorations = (options: PdfOptions, page: number, pages: number): string[] => {
  const ops: string[] = [];
  if (options.header) {
    const base = PAGE_H - MARGIN - 18;
    ops.push(logoOps(MARGIN, base - 4, 22));
    ops.push(textOp(MARGIN + 28, base + 2, 'F2', 14, options.header.brand));
    const caption = options.header.caption;
    if (caption) ops.push(textOp(PAGE_W - MARGIN - textWidth(caption, 9), base + 3, 'F1', 9, caption, MUTED));
    ops.push(lineOp(MARGIN, base - 12, PAGE_W - MARGIN, base - 12));
  }
  if (options.footer) {
    ops.push(lineOp(MARGIN, MARGIN + 12, PAGE_W - MARGIN, MARGIN + 12));
    const credit = options.footer.credit;
    if (credit) {
      let x = MARGIN;
      if (credit.prefix) {
        ops.push(textOp(x, MARGIN, 'F1', CREDIT.size, credit.prefix, MUTED));
        x += textWidth(credit.prefix, CREDIT.size) + CREDIT.gap;
      }
      if (credit.mark) {
        ops.push(markOps(credit.mark, x, MARGIN - 1.5, CREDIT.mark, INK));
        x += CREDIT.mark + CREDIT.gap;
      }
      ops.push(textOp(x, MARGIN, 'F2', CREDIT.size, credit.name, INK));
    } else if (options.footer.left) ops.push(textOp(MARGIN, MARGIN, 'F1', 8, options.footer.left, MUTED));
    const right = options.footer.right?.(page, pages);
    if (right) ops.push(textOp(PAGE_W - MARGIN - textWidth(right, 8), MARGIN, 'F1', 8, right, MUTED));
  }
  return ops;
};

/** Builds the PDF file. */
export const buildTextPdf = (blocks: readonly PdfBlock[], options: PdfOptions = {}): Uint8Array => {
  const laidOut = layout(blocks, options);
  const contents = laidOut.map((ops, i) =>
    [...decorations(options, i + 1, laidOut.length), ...ops].join('\n'),
  );
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) - 1 + 1; // 1-based object number
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // pages tree, filled once page numbers are known
  const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const info = add(`<< /Title (${escapePdf(toWinAnsi(options.title ?? 'TapLens'))}) /Producer (TapLens) >>`);
  const link = creditLink(options);
  const kids: number[] = [];
  for (const stream of contents) {
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const annots = link
      ? ` /Annots [${add(
          `<< /Type /Annot /Subtype /Link /Rect [${link.rect.map(num).join(' ')}] /Border [0 0 0] ` +
            `/A << /S /URI /URI (${escapePdf(link.url)}) >> >>`,
        )} 0 R]`
      : '';
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
          `/Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R${annots} >>`,
      ),
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
};
