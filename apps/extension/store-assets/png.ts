import { deflateSync, inflateSync } from 'node:zlib';

/**
 * Minimal PNG re-encoder for store assets (no dependency): browser screenshots are RGBA, the
 * Chrome Web Store asks for 24-bit PNG without alpha. Decodes 8-bit, non-interlaced RGB/RGBA,
 * requires every pixel to be opaque (a transparent pixel means a bug in the composition) and
 * writes 8-bit RGB (colour type 2). Deterministic: same pixels ⇒ same bytes.
 */

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type: string, data: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
};

export interface PngInfo {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  /** 2 = RGB, 6 = RGBA. */
  readonly colorType: number;
}

const readChunks = (png: Buffer) => {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const chunks: Array<{ type: string; data: Buffer }> = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('ascii', at + 4, at + 8);
    chunks.push({ type, data: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return chunks;
};

export const pngInfo = (png: Buffer): PngInfo => {
  const ihdr = readChunks(png).find((c) => c.type === 'IHDR')?.data;
  if (!ihdr) throw new Error('PNG without IHDR');
  return {
    width: ihdr.readUInt32BE(0),
    height: ihdr.readUInt32BE(4),
    bitDepth: ihdr.readUInt8(8),
    colorType: ihdr.readUInt8(9),
  };
};

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Raw pixels (RGB, 3 bytes per pixel) of an 8-bit non-interlaced RGB/RGBA PNG. */
const decodeRgb = (png: Buffer) => {
  const chunks = readChunks(png);
  const info = pngInfo(png);
  const ihdr = chunks[0]?.data;
  if (info.bitDepth !== 8 || ![2, 6].includes(info.colorType) || ihdr?.readUInt8(12) !== 0)
    throw new Error(`unsupported PNG (depth ${info.bitDepth}, colour type ${info.colorType})`);
  const bpp = info.colorType === 6 ? 4 : 3;
  const stride = info.width * bpp;
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const out = Buffer.alloc(info.width * info.height * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < info.height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? (line[x - bpp] as number) : 0;
      const b = prev[x] as number;
      const c = x >= bpp ? (prev[x - bpp] as number) : 0;
      const v = line[x] as number;
      line[x] =
        filter === 1
          ? v + a
          : filter === 2
            ? v + b
            : filter === 3
              ? v + ((a + b) >> 1)
              : filter === 4
                ? v + paeth(a, b, c)
                : v;
    }
    for (let x = 0; x < info.width; x++) {
      if (bpp === 4 && line[x * 4 + 3] !== 255)
        throw new Error(`transparent pixel at ${x},${y}: the composition must be fully opaque`);
      line.copy(out, (y * info.width + x) * 3, x * bpp, x * bpp + 3);
    }
    prev = line;
  }
  return { width: info.width, height: info.height, rgb: out };
};

/** Encodes RGB pixels; per row the filter with the smallest absolute sum (standard heuristic). */
const encodeRgb = (width: number, height: number, rgb: Buffer) => {
  const stride = width * 3;
  const filtered = Buffer.alloc((stride + 1) * height);
  const candidate = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const line = rgb.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? rgb.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    let best = { filter: 0, sum: Number.POSITIVE_INFINITY, bytes: Buffer.alloc(0) };
    for (let filter = 0; filter <= 4; filter++) {
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const a = x >= 3 ? (line[x - 3] as number) : 0;
        const b = prev[x] as number;
        const c = x >= 3 ? (prev[x - 3] as number) : 0;
        const predictor =
          filter === 1
            ? a
            : filter === 2
              ? b
              : filter === 3
                ? (a + b) >> 1
                : filter === 4
                  ? paeth(a, b, c)
                  : 0;
        const v = ((line[x] as number) - predictor) & 0xff;
        candidate[x] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < best.sum) best = { filter, sum, bytes: Buffer.from(candidate) };
    }
    filtered[y * (stride + 1)] = best.filter;
    best.bytes.copy(filtered, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(2, 9); // colour type: truecolour, no alpha
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(filtered, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

/** Browser screenshot (RGBA) → 24-bit RGB PNG, checked against the expected size. */
export const toOpaqueRgbPng = (png: Buffer, size: { width: number; height: number }): Buffer => {
  const { width, height, rgb } = decodeRgb(png);
  if (width !== size.width || height !== size.height)
    throw new Error(`expected ${size.width}×${size.height}, got ${width}×${height}`);
  const out = encodeRgb(width, height, rgb);
  const info = pngInfo(out);
  if (info.colorType !== 2 || info.bitDepth !== 8) throw new Error('re-encoding did not produce 24-bit RGB');
  return out;
};
