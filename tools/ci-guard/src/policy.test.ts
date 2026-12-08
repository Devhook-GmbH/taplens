import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkWorkflow, configRefs, GATE_STEP_NAME, isGated, OPTIONAL_KEYS, parseWorkflow } from './policy';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const workflowsDir = path.join(root, '.github/workflows');
const canonical = readFileSync(path.join(root, '.github/scripts/require-config.sh'), 'utf8');
const files = readdirSync(workflowsDir).filter((f) => /\.ya?ml$/.test(f));
const workflows = files.map((f) => parseWorkflow(f, readFileSync(path.join(workflowsDir, f), 'utf8')));

describe('repository workflows', () => {
  it('exist for CI, deploy, release, canary, infra and backend', () => {
    expect(files.sort()).toEqual([
      'canary.yml',
      'cd-backend.yml',
      'cd-web.yml',
      'ci.yml',
      'infra.yml',
      'release.yml',
    ]);
  });

  it.each(workflows.map((wf) => [wf.file, wf] as const))('%s complies with the CI policy', (_file, wf) => {
    expect(checkWorkflow(wf, canonical)).toEqual([]);
  });

  it('every referenced key is documented in docs/setup-secrets.md', () => {
    const docs = readFileSync(path.join(root, 'docs/setup-secrets.md'), 'utf8');
    const keys = new Set(workflows.flatMap((wf) => [...configRefs(wf.doc)]));
    const undocumented = [...keys].filter((k) => !docs.includes(`\`${k}\``));
    expect(undocumented).toEqual([]);
  });

  it('documents only optional keys that exist', () => {
    const keys = new Set(workflows.flatMap((wf) => [...configRefs(wf.doc)]));
    expect([...OPTIONAL_KEYS].filter((k) => !keys.has(k))).toEqual([]);
  });
});

describe('policy checker (catches violations)', () => {
  const gateStep = (required: string, env: Record<string, string> = {}) => ({
    name: GATE_STEP_NAME,
    shell: 'bash',
    env: { REQUIRED: required, ...env },
    run: canonical,
  });

  it('rejects invalid YAML and duplicate keys', () => {
    expect(() => parseWorkflow('bad.yml', 'on: [push\njobs: {}')).toThrow();
    expect(() => parseWorkflow('dup.yml', 'on: push\non: pull_request\n')).toThrow();
    expect(() => parseWorkflow('empty.yml', '')).toThrow(/empty/);
  });

  it('flags a job that uses configuration without a gate', () => {
    const wf = parseWorkflow(
      'x.yml',
      'on: push\npermissions: {}\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${{ secrets.TOKEN }}\n',
    );
    expect(checkWorkflow(wf, canonical)).toEqual(
      expect.arrayContaining([
        'x.yml: no fail-fast configuration gate',
        'x.yml: job "deploy" uses TOKEN but is not behind the gate',
        'x.yml: TOKEN is used but not checked by the gate',
      ]),
    );
  });

  it('flags drifted gate scripts, wrong shells, bad mappings, unpinned actions and missing permissions', () => {
    const wf = {
      file: 'y.yml',
      doc: {
        jobs: {
          a: {
            steps: [
              { ...gateStep('TOKEN', { TOKEN: '${{ vars.OTHER }}' }), run: 'echo drift', shell: 'sh' },
              { uses: 'actions/checkout@v4' },
              { uses: './.github/actions/setup' },
              { uses: 'docker://alpine:3' },
            ],
          },
        },
      },
    };
    expect(checkWorkflow(wf, canonical)).toEqual([
      'y.yml: missing top-level permissions',
      'y.yml: OTHER is used but not checked by the gate',
      'y.yml: gate in "a" differs from require-config.sh',
      'y.yml: gate in "a" must use shell: bash',
      'y.yml: gate in "a" does not map TOKEN to vars.TOKEN/secrets.TOKEN',
      'y.yml: job "a" uses unpinned action actions/checkout@v4',
    ]);
  });

  it('accepts jobs gated transitively through needs, and keys mapped at workflow level', () => {
    const wf = {
      file: 'z.yml',
      doc: {
        permissions: {},
        env: { SITE: '${{ vars.SITE }}' },
        jobs: {
          pre: { steps: [gateStep('SITE TOKEN', { TOKEN: '${{ secrets.TOKEN }}' })] },
          build: { needs: 'pre', steps: [{ run: 'echo ${{ secrets.TOKEN }}' }] },
          ship: { needs: ['build'], steps: [{ run: 'echo ${{ vars.SITE }}' }] },
          flag: { if: "vars.ENABLE_BACKEND_DEPLOY == 'true'", steps: [{ run: 'true' }] },
        },
      },
    };
    expect(checkWorkflow(wf, canonical)).toEqual([]);
    expect(isGated(wf.doc.jobs, 'ship')).toBe(true);
    expect(isGated(wf.doc.jobs, 'missing')).toBe(false);
  });

  it('includes conditional keys in coverage', () => {
    const wf = {
      file: 'c.yml',
      doc: {
        permissions: {},
        jobs: {
          plan: {
            steps: [
              {
                ...gateStep('A', {
                  A: '${{ vars.A }}',
                  CONDITIONAL_FLAG: 'ENABLE_SUPABASE',
                  REQUIRED_IF_FLAG: 'B',
                  B: '${{ secrets.B }}',
                }),
              },
              { run: 'echo ${{ secrets.B }} ${{ vars.ENABLE_SUPABASE }}' },
            ],
          },
        },
      },
    };
    expect(checkWorkflow(wf, canonical)).toEqual([]);
  });

  it('ignores GITHUB_TOKEN and handles empty values', () => {
    expect([...configRefs({ a: '${{ secrets.GITHUB_TOKEN }} ${{ vars.X }}' })]).toEqual(['X']);
    expect(configRefs(undefined).size).toBe(0);
    expect(checkWorkflow({ file: 'e.yml', doc: { permissions: {} } }, canonical)).toEqual([
      'e.yml: no jobs',
      'e.yml: no fail-fast configuration gate',
    ]);
  });
});
