/**
 * Minimal text-only PDF 1.4 writer (pure, deterministic, dependency-free: ~3 KB instead of a
 * 300 KB library). A4 pages, the standard Helvetica fonts (no embedding), WinAnsi encoding,
 * word wrapping and pagination. Enough for a tournament decklist and a sideboard guide.
 */
export type PdfBlock =
  | { readonly kind: 'title'; readonly text: string }
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'gap' };

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 50;
const STYLE = {
  title: { font: 'F2', size: 18, lead: 26 },
  heading: { font: 'F2', size: 12, lead: 20 },
  text: { font: 'F1', size: 10, lead: 14 },
} as const;
/** Average Helvetica glyph width ≈ 0.52 em: conservative wrapping without metric tables. */
const AVG_WIDTH = 0.52;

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

export const wrap = (text: string, size: number, width = PAGE_W - 2 * MARGIN): string[] => {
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

/** Lays out the blocks into pages of PDF text operators. */
const layout = (blocks: readonly PdfBlock[]): string[] => {
  const pages: string[][] = [[]];
  let y = PAGE_H - MARGIN;
  const page = () => pages[pages.length - 1] as string[];
  for (const block of blocks) {
    if (block.kind === 'gap') {
      y -= 8;
      continue;
    }
    const style = STYLE[block.kind];
    for (const line of wrap(block.text, style.size)) {
      if (y - style.lead < MARGIN) {
        pages.push([]);
        y = PAGE_H - MARGIN;
      }
      y -= style.lead;
      page().push(
        `BT /${style.font} ${style.size} Tf ${MARGIN} ${y} Td (${escapePdf(toWinAnsi(line))}) Tj ET`,
      );
    }
  }
  return pages.map((ops) => ops.join('\n'));
};

/** Builds the PDF file. `title` goes into the document information dictionary. */
export const buildTextPdf = (blocks: readonly PdfBlock[], title = 'TapLens'): Uint8Array => {
  const contents = layout(blocks);
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) - 1 + 1; // 1-based object number
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // pages tree, filled once page numbers are known
  const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const info = add(`<< /Title (${escapePdf(toWinAnsi(title))}) /Producer (TapLens) >>`);
  const kids: number[] = [];
  for (const stream of contents) {
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
          `/Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`,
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
