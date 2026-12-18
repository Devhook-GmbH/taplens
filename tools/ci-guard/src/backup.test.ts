import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
