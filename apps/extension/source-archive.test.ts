import { deflateRawSync } from 'node:zlib';
import { auditSourceArchive, BUILD_ENV_FILE, zipEntries } from './source-archive';

const complete = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
  '.npmrc',
  '.nvmrc',
  'apps/extension/package.json',
  'apps/extension/wxt.config.ts',
  'apps/extension/BUILD-FROM-SOURCE.md',
  'apps/extension/.env.example',
  BUILD_ENV_FILE,
  'apps/extension/src/entrypoints/background.ts',
  'packages/shared/package.json',
  'packages/shared/src/index.ts',
  'packages/ui/package.json',
];

/** A real (stored) zip with the given entry names, built by hand: no dependency. */
const zipOf = (names: readonly string[]) => {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const name of names) {
    const n = Buffer.from(name);
    const data = deflateRawSync(Buffer.from('x'));
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(1, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(1, 24);
    ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(offset, 42);
    local.push(lh, n, data);
    central.push(ch, n);
    offset += lh.length + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, cd, eocd]));
};

describe('AMO source archive audit', () => {
  it('accepts the minimal monorepo slice a reviewer needs', () => {
    expect(auditSourceArchive(complete)).toEqual([]);
  });

  it('names every missing file a rebuild needs', () => {
    const problems = auditSourceArchive(complete.filter((f) => !/pnpm-lock|packages\/ui\/package/.test(f)));
    expect(problems).toEqual(['missing pnpm-lock.yaml', 'missing packages/ui/package.json']);
  });

  it.each([
    ['apps/extension/.env', 'local env file'],
    ['.env.local', 'local env file'],
    ['apps/extension/.env.production', 'local env file'],
    ['certs/dev.pem', 'key material'],
    ['apps/extension/coverage/index.html', 'build or test output'],
    ['packages/ui/node_modules/react/index.js', 'build or test output'],
    ['apps/extension/.output/firefox-mv3/manifest.json', 'build or test output'],
    ['apps/extension/store-assets/png/en/01-live-overlay.png', 'store screenshots'],
    ['apps/web/src/pages/index.astro', 'outside the extension slice'],
    ['supabase/functions/admin-api/index.ts', 'outside the extension slice'],
    ['.github/workflows/release.yml', 'outside the extension slice'],
  ])('rejects %s (%s)', (file, why) => {
    expect(auditSourceArchive([...complete, file])).toEqual([`${why}: ${file}`]);
  });

  it('reads entry names from a zip central directory', () => {
    expect(zipEntries(zipOf(['a.txt', 'dir/b.json']))).toEqual(['a.txt', 'dir/b.json']);
    expect(() => zipEntries(new Uint8Array(40))).toThrow(/not a zip/);
  });
});
