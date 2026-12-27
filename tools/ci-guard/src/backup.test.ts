import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseWorkflow, type Step } from './policy';

// Nightly DB backup + GDPR retention watchdog (ADR-0057): the script's guards and pure parts, and the
// workflow invariants that make a missed heartbeat mean "no verified, encrypted backup".
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const script = path.join(root, 'supabase/backup/backup.sh');
const run = (args: string[], env: Record<string, string> = {}, input = '') =>
  spawnSync('bash', [script, ...args], {
    input,
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', ...env },
  });

describe('backup.sh', () => {
  it('prunes only backups past the cutoff, and never the newest BACKUP_KEEP_MIN', () => {
    const keys = [
      'p/taplens-db-20261218T044700Z.tar.age',
      'p/taplens-db-20261217T044700Z.tar.age',
      'p/taplens-db-20261101T044700Z.tar.age',
      'p/taplens-db-20261031T044700Z.tar.age',
      'p/taplens-db-20261030T044700Z.tar.age',
      'p/taplens-db-20261030T044700Z.tar.age.sha256',
      'p/unrelated.txt',
    ].join('\n');
    const prune = (keep: string) =>
      run(['prune-candidates', '20261118T000000Z'], { BACKUP_KEEP_MIN: keep }, keys)
        .stdout.trim()
        .split('\n')
        .filter(Boolean);
    expect(prune('2')).toEqual([
      'p/taplens-db-20261101T044700Z.tar.age',
      'p/taplens-db-20261031T044700Z.tar.age',
      'p/taplens-db-20261030T044700Z.tar.age',
    ]);
    // A long outage must not wipe the last good backups: the newest N survive whatever their age.
    expect(prune('4')).toEqual(['p/taplens-db-20261030T044700Z.tar.age']);
    expect(prune('9')).toEqual([]);
  });

  it.each([
    [
      'an invalid age recipient',
      ['seal', '/nonexistent', '/tmp/taplens-db-20261218T044700Z.tar.age'],
      { BACKUP_AGE_RECIPIENT: 'AGE-SECRET-KEY-1X' },
      'not an age public key',
    ],
    [
      'an archive name the pruning would not recognise',
      ['seal', '/nonexistent', '/tmp/backup.tar.age'],
      { BACKUP_AGE_RECIPIENT: `age1${'q'.repeat(58)}` },
      'archive name must match',
    ],
    [
      'a destination that is not s3://bucket/prefix',
      ['upload', '/tmp/taplens-db-20261218T044700Z.tar.age'],
      { BACKUP_S3_URI: 's3://bucket' },
      'BACKUP_S3_URI must be',
    ],
    [
      'a restore without a dump',
      ['restore', '/nonexistent', 'postgresql://x'],
      {},
      'has no data.sql/manifest.json',
    ],
    [
      'an unknown database target',
      ['dump', '/tmp/x'],
      { DB_TARGET: 'postgresql://user:pw@host/db' },
      "DB_TARGET must be 'linked'",
    ],
    ['an unknown command', ['drop'], {}, 'usage: backup.sh'],
  ])('refuses %s before touching anything', (_case, args, env, message) => {
    const result = run(args, env);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    // Guards print names and rules, never the value they rejected.
    expect(result.stderr).not.toContain('user:pw');
  });
});

// A stand-in Supabase CLI (SUPABASE_BIN): `db dump` writes minimal files, `db query` prints
// FAKE_QUERY_OUTPUT. The first nightly run failed because the real CLI prints a bare JSON array while
// the script read `.rows`; both shapes must work for the dump manifest and the GDPR watchdog.
describe('backup.sh against the Supabase CLI query output', () => {
  const fakeCli = `#!/usr/bin/env bash
set -eu
if [[ "\${1:-}" == "--version" ]]; then echo "fake 0.0.0"; exit 0; fi
if [[ "$1 $2" == "db query" ]]; then printf '%s\\n' "$FAKE_QUERY_OUTPUT"; exit 0; fi
[[ -n "\${FAKE_ARGS_LOG:-}" ]] && printf '%s\\n' "$*" >>"$FAKE_ARGS_LOG"
out="" data=0 prev=""
for a in "$@"; do
  [[ "$prev" == "-f" ]] && out=$a
  [[ "$a" == "--data-only" ]] && data=1
  prev=$a
done
if ((data)); then
  printf 'COPY "public"."update_hash_key" ("k") FROM stdin;\\nk\\n\\\\.\\nCOPY "auth"."users" ("id") FROM stdin;\\n1\\n2\\n\\\\.\\n' >"$out"
else
  echo 'CREATE TABLE "public"."t" ();' >"$out"
fi
`;
  const withCli = (test: (dir: string, bin: string) => void) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'taplens-backup-test-'));
    try {
      const bin = path.join(dir, 'supabase');
      writeFileSync(bin, fakeCli);
      chmodSync(bin, 0o755);
      test(dir, bin);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const shapes = {
    'a bare array (Supabase CLI 3.x)': (rows: object[]) => JSON.stringify(rows, null, 2),
    'a {rows} envelope': (rows: object[]) => JSON.stringify({ rows }, null, 2),
  };
  const checks = (failing = -1) =>
    Array.from({ length: 9 }, (_, i) => ({
      check_name: `check ${i}`,
      ok: i !== failing,
      detail: i === failing ? '3 row(s) past retention' : 'ok',
    }));

  it.each(Object.entries(shapes))('writes the dump manifest when the query prints %s', (_shape, print) =>
    withCli((dir, bin) => {
      const result = run(['dump', path.join(dir, 'out')], {
        SUPABASE_BIN: bin,
        GITHUB_SHA: 'abc123',
        FAKE_QUERY_OUTPUT: print([{ version: '20261218120000' }]),
      });
      expect(result.stderr).not.toContain('::error');
      expect(result.status).toBe(0);
      const manifest = JSON.parse(readFileSync(path.join(dir, 'out/manifest.json'), 'utf8'));
      expect(manifest).toMatchObject({
        lastMigration: '20261218120000',
        commit: 'abc123',
        rows: { 'public.update_hash_key': 1, 'auth.users': 2 },
      });
    }),
  );

  it('leaves live credentials and derived tables out of the data dump', () =>
    withCli((dir, bin) => {
      const log = path.join(dir, 'args.log');
      const result = run(['dump', path.join(dir, 'out')], {
        SUPABASE_BIN: bin,
        FAKE_ARGS_LOG: log,
        FAKE_QUERY_OUTPUT: JSON.stringify([{ version: '20261227120000' }]),
      });
      expect(result.status).toBe(0);
      const dataDump = readFileSync(log, 'utf8')
        .split('\n')
        .find((line) => line.includes('--data-only'));
      const excluded = /-x (\S+)/.exec(dataDump ?? '')?.[1]?.split(',') ?? [];
      expect(excluded).toEqual(expect.arrayContaining(['auth.sessions', 'auth.refresh_tokens']));
      // Seeded by its migration and rebuilt by pg_cron every 5 minutes (ADR-0065): restoring the
      // backed-up rows on top of the seeded ones would break the nightly restore proof.
      expect(excluded).toContain('public.ops_metric_values');
    }));

  it.each(Object.entries(shapes))('passes the GDPR watchdog when the query prints %s', (_shape, print) =>
    withCli((_dir, bin) => {
      const result = run(['retention-check'], { SUPABASE_BIN: bin, FAKE_QUERY_OUTPUT: print(checks()) });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('retention ok');
    }),
  );

  it('fails the GDPR watchdog on a failing check, and on a query that drifted to fewer rows', () =>
    withCli((_dir, bin) => {
      const failing = run(['retention-check'], {
        SUPABASE_BIN: bin,
        FAKE_QUERY_OUTPUT: JSON.stringify(checks(4)),
      });
      expect(failing.status).toBe(1);
      expect(failing.stdout).toContain('FAIL  check 4: 3 row(s) past retention');
      expect(failing.stderr).toContain('retention check failed');
      const drifted = run(['retention-check'], {
        SUPABASE_BIN: bin,
        FAKE_QUERY_OUTPUT: JSON.stringify(checks().slice(1)),
      });
      expect(drifted.status).toBe(1);
    }));

  it('refuses query output of any other shape', () =>
    withCli((_dir, bin) => {
      const result = run(['retention-check'], { SUPABASE_BIN: bin, FAKE_QUERY_OUTPUT: '{"error":"x"}' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('retention query failed');
    }));
});

describe('backup.yml', () => {
  const wf = parseWorkflow(
    'backup.yml',
    readFileSync(path.join(root, '.github/workflows/backup.yml'), 'utf8'),
  );
  const jobs = wf.doc.jobs ?? {};
  const names = (id: string) => (jobs[id]?.steps ?? []).map((s: Step) => s.name ?? s.uses ?? '');

  it('pings each heartbeat as the very last step, so any failure before it skips the ping', () => {
    for (const id of ['backup', 'retention']) {
      const steps = jobs[id]?.steps ?? [];
      expect(steps.at(-1)?.run, id).toBe('.github/scripts/pulse-heartbeat.sh');
      expect(steps.at(-1)?.if, id).toBeUndefined();
      expect(
        steps.filter((s) => s.run === '.github/scripts/pulse-heartbeat.sh'),
        id,
      ).toHaveLength(1);
    }
  });

  it('proves the dump restores before sealing it, drops the plaintext and uploads only the sealed archive', () => {
    const order = names('backup');
    const at = (prefix: string) => order.findIndex((n) => n.startsWith(prefix));
    expect(at('Dump')).toBeGreaterThan(-1);
    expect(at('Dump')).toBeLessThan(at('Prove it restores'));
    expect(at('Prove it restores')).toBeLessThan(at('Seal'));
    expect(at('Seal')).toBeLessThan(at('Upload'));
    const seal = jobs.backup?.steps?.[at('Seal')];
    expect(seal?.run).toContain('rm -rf "$RUNNER_TEMP/db-backup"');
    expect(jobs.backup?.steps?.[at('Upload')]?.env?.ARCHIVE).toBe('${{ steps.seal.outputs.archive }}');
  });

  it('gives the encryption step only the public key, never an age identity', () => {
    const text = readFileSync(path.join(root, '.github/workflows/backup.yml'), 'utf8');
    expect(text).not.toMatch(/AGE-SECRET-KEY|age -d|backup\.sh open/);
  });
});
