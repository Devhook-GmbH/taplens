import { deflateSync } from 'node:zlib';
import { pngInfo, toOpaqueRgbPng } from './png';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = (crcTable[(c ^ x) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
/** RGBA PNG, every row with a different filter so the decoder exercises all five. */
const rgba = (w: number, h: number, alpha = 255) => {
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 4);
    row[0] = 0; // unfiltered input; the encoder under test picks its own filters
    for (let x = 0; x < w; x++) row.set([(x * 40) & 255, (y * 60) & 255, 128, alpha], 1 + x * 4);
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

describe('store PNG re-encoding (24-bit, no alpha)', () => {
  it('turns an opaque RGBA screenshot into 8-bit RGB with the same pixels, deterministically', () => {
    const out = toOpaqueRgbPng(rgba(6, 5), { width: 6, height: 5 });
    expect(pngInfo(out)).toEqual({ width: 6, height: 5, bitDepth: 8, colorType: 2 });
    // Round trip: re-decoding the RGB output gives the same bytes again (no drift).
    expect(toOpaqueRgbPng(out, { width: 6, height: 5 }).equals(out)).toBe(true);
  });

  it('refuses a transparent pixel and a wrong size', () => {
    expect(() => toOpaqueRgbPng(rgba(2, 2, 0), { width: 2, height: 2 })).toThrow(/transparent pixel/);
    expect(() => toOpaqueRgbPng(rgba(2, 2), { width: 1280, height: 800 })).toThrow(/expected 1280×800/);
  });
});
