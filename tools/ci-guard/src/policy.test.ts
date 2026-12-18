import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { floorProblems, parseCoverageFloor, vitestConfigProblems } from './coverage';
import {
  aggregatorProblems,
  checkWorkflow,
  configRefs,
  FLEET_GROUP,
  GATE_STEP_NAME,
  GATE_WORKING_DIRECTORY,
  HEAVY_JOBS,
  HEAVY_LABEL,
  HOSTED_WORKFLOWS,
  isGated,
  type Job,
  matrixValues,
  OPTIONAL_KEYS,
  parseWorkflow,
  RUNNER_EXPRESSIONS,
  runnerClassOf,
} from './policy';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const workflowsDir = path.join(root, '.github/workflows');
const canonical = readFileSync(path.join(root, '.github/scripts/require-config.sh'), 'utf8');
const files = readdirSync(workflowsDir).filter((f) => /\.ya?ml$/.test(f));
const workflows = files.map((f) => parseWorkflow(f, readFileSync(path.join(workflowsDir, f), 'utf8')));
const gateKeysOf = (job: { steps?: Array<{ name?: string; env?: Record<string, string> }> } | undefined) =>
  String(job?.steps?.[0]?.name === GATE_STEP_NAME ? job.steps[0].env?.REQUIRED : '')
    .split(/\s+/)
    .filter(Boolean);

describe('repository workflows', () => {
  it('exist for CI, deploy, release, canary, infra, backend, backups, monitors and the metagame refresh', () => {
    expect(files.sort()).toEqual([
      'backup.yml',
      'canary.yml',
      'cd-backend.yml',
      'cd-web.yml',
      'ci.yml',
      'config-audit.yml',
      'infra.yml',
      'monitoring.yml',
      'release.yml',
      'update-metagame.yml',
    ]);
  });

  it.each(workflows.map((wf) => [wf.file, wf] as const))('%s complies with the CI policy', (_file, wf) => {
    expect(checkWorkflow(wf, canonical)).toEqual([]);
  });

  it('never applies infrastructure automatically: dispatch + apply=true + reviewed plan digest (ADR-0012)', () => {
    const infra = workflows.find((w) => w.file === 'infra.yml')?.doc;
    const jobs = infra?.jobs ?? {};
    const apply = jobs.apply;
    expect(apply?.if).toBe(
      "github.event_name == 'workflow_dispatch' && inputs.apply && github.ref == 'refs/heads/main'",
    );
    const inputs = (infra?.on as { workflow_dispatch?: { inputs?: Record<string, { default?: unknown }> } })
      ?.workflow_dispatch?.inputs;
    expect(inputs?.apply?.default).toBe(false);
    expect(inputs?.plan_digest?.default).toBe('');
    const verify = apply?.steps?.[0];
    expect(verify?.name).toBe('Verify the plan is the one that was reviewed');
    expect(verify?.env).toEqual({
      REVIEWED: '${{ inputs.plan_digest }}',
      PLANNED: '${{ needs.plan.outputs.digest }}',
    });
    expect(String(verify?.run)).toContain('"$REVIEWED" != "$PLANNED"');
    expect((jobs.plan as { outputs?: Record<string, string> } | undefined)?.outputs?.digest).toBe(
      '${{ steps.plan.outputs.digest }}',
    );
    expect(String(apply?.steps?.at(-1)?.run)).toBe('tofu apply -auto-approve tfplan');
  });

  it('submits to the stores with wxt-publish-extension, never `wxt submit` (0.3.0 release failure)', () => {
    // `wxt submit` loads wxt.config.ts first: without the WXT_* build env of the build job it exits 1
    // and prints nothing. The standalone publisher needs only the store credentials.
    const releaseSources = readdirSync(path.join(root, 'tools/release/src'))
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f): [string, string] => [
        `tools/release/src/${f}`,
        readFileSync(path.join(root, 'tools/release/src', f), 'utf8'),
      ]);
    // Parsed YAML (comments dropped) and spawn argument lists (comments may explain the rule).
    const runs = workflows.map((w): [string, string] => [w.file, JSON.stringify(w.doc)]);
    const offending = [
      ...runs.filter(([, text]) => /\bwxt submit\b/.test(String(text))),
      ...releaseSources.filter(([, text]) => /'wxt',\s*'submit'/.test(String(text))),
    ].map(([file]) => file);
    expect(offending).toEqual([]);
    const release = runs.find(([file]) => file === 'release.yml')?.[1] ?? '';
    expect(release).toContain('wxt-publish-extension');
    expect(releaseSources.find(([f]) => f.endsWith('submit-chrome.ts'))?.[1]).toContain(
      "'wxt-publish-extension'",
    );
  });

  it('release tooling (store publish, changelog e-mail) runs from the trunk, only the build checks out the tag', () => {
    // A re-ship (workflow_dispatch tag=…) must pick up tooling fixed on main: the 0.3.0 e-mail job
    // checked out the tag and kept running the broken sender. What ships comes from the tag's build.
    const release = workflows.find((w) => w.file === 'release.yml')?.doc as {
      jobs: Record<string, { steps?: Array<{ uses?: string; with?: { ref?: string } }> }>;
    };
    const tagCheckouts = Object.entries(release.jobs)
      .filter(([, job]) =>
        (job.steps ?? []).some((s) => s.uses?.startsWith('actions/checkout@') && s.with?.ref !== undefined),
      )
      .map(([name]) => name);
    expect(tagCheckouts).toEqual(['build']);
  });

  describe('release.yml ships every store on its own switch, and re-ships one store alone', () => {
    type ReleaseJob = Job & { if?: string; environment?: string; env?: Record<string, string> };
    const release = workflows.find((w) => w.file === 'release.yml')?.doc as {
      on: { workflow_dispatch: { inputs: Record<string, { options?: string[]; default?: unknown }> } };
      jobs: Record<string, ReleaseJob>;
    };
    const jobs = release.jobs;
    const stepEnv = (job: string, name: RegExp) =>
      jobs[job]?.steps?.find((s) => name.test(s.name ?? ''))?.env;

    it('offers all, one store at a time, or the e-mail alone', () => {
      const only = release.on.workflow_dispatch.inputs.only;
      expect(only?.options).toEqual(['all', 'chrome', 'firefox', 'edge', 'email']);
      expect(only?.default).toBe('all');
    });

    it.each([
      ['publish-chrome', 'chrome', ''],
      ['publish-firefox', 'firefox', "vars.ENABLE_AMO_SUBMIT == 'true' && "],
      ['publish-edge', 'edge', "vars.ENABLE_EDGE_SUBMIT == 'true' && "],
    ])('%s runs on a release, on only=all and on only=%s, never on another store', (job, store, flag) => {
      expect(jobs[job]?.needs).toEqual(['release-please', 'build']);
      expect(jobs[job]?.if).toBe(`${flag}contains(fromJSON('["", "all", "${store}"]'), inputs.only || '')`);
    });

    it('keeps Edge off and behind its own environment and credentials until switched on', () => {
      const edge = jobs['publish-edge'];
      expect(edge?.environment).toBe('edge-add-ons');
      expect(OPTIONAL_KEYS.has('ENABLE_EDGE_SUBMIT')).toBe(true);
      expect(gateKeysOf(edge)).toEqual(['EDGE_PRODUCT_ID', 'EDGE_CLIENT_ID', 'EDGE_API_KEY']);
      const publish = edge?.steps?.at(-1);
      expect(publish?.run).toContain('wxt-publish-extension');
      expect(publish?.run).toContain('EDGE_ZIP=');
      expect(publish?.run).not.toMatch(/CHROME_ZIP|FIREFOX_ZIP/);
    });

    it('a one-store re-ship reuses the released packages, checksum-verified, instead of rebuilding', () => {
      expect(jobs.build?.env?.RESHIP_ONE).toBe(
        `\${{ contains(fromJSON('["chrome", "firefox", "edge"]'), inputs.only || '') }}`,
      );
      const steps = jobs.build?.steps ?? [];
      const fetch = steps.find((s) => /^Re-ship one store/.test(s.name ?? ''));
      expect(fetch?.if).toBe("env.RESHIP_ONE == 'true'");
      expect(fetch?.run).toContain('gh release download');
      expect(fetch?.run).toContain('sha256sum --check --strict SHA256SUMS');
      // Nothing is rebuilt or re-attached to the release in a one-store re-ship.
      for (const step of steps.filter((s) => /zip|lint:firefox|release upload/.test(String(s.run ?? '')))) {
        if (step === fetch) continue;
        expect(step.if, String(step.run)).toBe("env.RESHIP_ONE != 'true'");
      }
    });

    it('lists AMO versions for Firefox desktop only (regression: untested Android compatibility)', () => {
      expect(stepEnv('publish-firefox', /AMO/)?.FIREFOX_COMPATIBILITY).toBe('firefox');
      const config = readFileSync(path.join(root, 'apps/extension/wxt.config.ts'), 'utf8');
      expect(config).not.toMatch(/^\s*gecko_android\s*:/m);
    });
  });

  describe.each([
    ['cd-web.yml', 'cd-web-production'],
    ['cd-backend.yml', 'cd-backend-production'],
  ])('%s deploys only the tip of main (ADR-0043)', (file, group) => {
    // 2026-12-16: CI of 3a9633b ended 58 min after CI of its child ad6e9ae (heavy-runner queue), and
    // its deploy shipped 3a9633b over ad6e9ae: "reachable from main" let an older commit roll back.
    type Step = { id?: string; uses?: string; env?: Record<string, string>; with?: { script?: string } };
    type DeployJob = { needs?: unknown; if?: string; concurrency?: unknown; steps?: Step[] };
    const doc = workflows.find((w) => w.file === file)?.doc as {
      concurrency?: unknown;
      jobs: Record<string, DeployJob & { outputs?: Record<string, string> }>;
    };
    const tip = doc.jobs.target?.steps?.find((s) => s.id === 'tip');

    it('decides in a target job outside the deploy queue; the deploy job needs its verdict', () => {
      expect(tip?.uses).toMatch(/^actions\/github-script@[0-9a-f]{40}$/);
      expect(tip?.env?.SHA).toBe('${{ github.event.workflow_run.head_sha || github.sha }}');
      expect(doc.jobs.target?.outputs?.deploy).toBe('${{ steps.tip.outputs.deploy }}');
      expect(doc.jobs.target?.concurrency).toBeUndefined();
      // Workflow-level concurrency would queue stale runs too, and a stale pending run replaces a newer one.
      expect(doc.concurrency).toBeUndefined();
      expect(doc.jobs.deploy?.concurrency).toEqual({ group, 'cancel-in-progress': false });
      expect(doc.jobs.deploy?.needs).toBe('target');
      expect(doc.jobs.deploy?.if).toContain("needs.target.outputs.deploy == 'true'");
      // The checkout follows the same commit the target job verified.
      const checkout = doc.jobs.deploy?.steps?.find((s) => s.uses?.startsWith('actions/checkout@')) as
        | { with?: { ref?: string } }
        | undefined;
      expect(checkout?.with?.ref).toBe(tip?.env?.SHA);
    });

    // Runs the step's own script against a fake GitHub API (no network).
    const decide = async (status: string) => {
      const outputs: Record<string, string> = {};
      const failures: string[] = [];
      const core = {
        info: () => {},
        notice: () => {},
        setOutput: (k: string, v: string) => {
          outputs[k] = v;
        },
        setFailed: (m: string) => {
          failures.push(m);
        },
      };
      const github = {
        rest: { repos: { compareCommitsWithBasehead: async () => ({ data: { status, ahead_by: 1 } }) } },
      };
      const run = new Function(
        'github',
        'context',
        'core',
        'process',
        `return (async () => {${tip?.with?.script}})();`,
      );
      await run(github, { repo: { owner: 'o', repo: 'r' } }, core, { env: { SHA: 'abc1234' } });
      return { deploy: outputs.deploy, failed: failures.length > 0 };
    };

    it.each([
      ['identical', 'the tip of main → deploy', { deploy: 'true', failed: false }],
      ['ahead', 'an older commit of main → skip, green', { deploy: 'false', failed: false }],
      ['behind', 'a commit not on main → refuse', { deploy: undefined, failed: true }],
      ['diverged', 'a branch off main → refuse', { deploy: undefined, failed: true }],
    ])('%s: %s', async (status, _name, expected) => {
      expect(await decide(status)).toEqual(expected);
    });
  });

  it('never points a test origin at a Fetch "bad port" (Firefox/WebKit block it before page.route)', () => {
    // https://fetch.spec.whatwg.org/#port-blocking
    const BAD_PORTS = new Set([
      1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104,
      109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515,
      526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049,
      3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
    ]);
    const offending = workflows.flatMap((w) =>
      [...JSON.stringify(w.doc).matchAll(/https?:\/\/(?:127\.0\.0\.1|localhost):(\d+)/g)]
        .filter((m) => BAD_PORTS.has(Number(m[1])))
        .map((m) => `${w.file}: ${m[0]}`),
    );
    expect(offending).toEqual([]);
  });

  it('every referenced key is documented in docs/setup-secrets.md', () => {
    const docs = readFileSync(path.join(root, 'docs/setup-secrets.md'), 'utf8');
    const keys = new Set(workflows.flatMap((wf) => [...configRefs(wf.doc)]));
    const undocumented = [...keys].filter((k) => !docs.includes(`\`${k}\``));
    expect(undocumented).toEqual([]);
  });

  describe('docs/setup-secrets.md is aligned 1:1 with the workflows', () => {
    const docs = readFileSync(path.join(root, 'docs/setup-secrets.md'), 'utf8');
    const section = (n: number) => docs.slice(docs.indexOf(`\n## ${n}. `), docs.indexOf(`\n## ${n + 1}. `));
    /** Table rows of a section: first cell (backticked name) → the rest of the row. */
    const rows = (text: string) =>
      new Map([...text.matchAll(/^\| `([A-Za-z0-9_-]+)`\s*\|(.*)$/gm)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const ymlIn = (cell: string) => [...cell.matchAll(/`([\w-]+\.yml)`/g)].map((m) => m[1]).sort();
    const refsOf = (kind: 'secrets' | 'vars') => {
      const users = new Map<string, string[]>();
      for (const wf of workflows) {
        for (const [, k, key] of JSON.stringify(wf.doc).matchAll(/\b(vars|secrets)\.([A-Z][A-Z0-9_]*)\b/g)) {
          if (k !== kind || !key || key === 'GITHUB_TOKEN') continue;
          users.set(key, [...new Set([...(users.get(key) ?? []), wf.file])].sort());
        }
      }
      return users;
    };
    const secretRows = rows(section(2));
    const variableRows = rows(section(3));

    it('documents every Secret in §2 with exactly the workflows that use it', () => {
      const used = refsOf('secrets');
      expect([...secretRows.keys()].sort()).toEqual([...used.keys()].sort());
      for (const [key, files] of used) expect(ymlIn(secretRows.get(key) ?? ''), key).toEqual(files);
    });

    it('documents every Variable in §3, and no stale ones', () => {
      expect([...variableRows.keys()].sort()).toEqual([...refsOf('vars').keys()].sort());
    });

    it('lists every GitHub environment in §1 with exactly the workflows that use it', () => {
      const used = new Map<string, string[]>();
      for (const wf of workflows) {
        for (const job of Object.values(wf.doc.jobs ?? {})) {
          const env = job.environment;
          const name = typeof env === 'string' ? env : (env as { name?: string } | undefined)?.name;
          if (name) used.set(name, [...new Set([...(used.get(name) ?? []), wf.file])].sort());
        }
      }
      const envRows = rows(section(1));
      expect([...envRows.keys()].sort()).toEqual([...used.keys()].sort());
      for (const [name, files] of used) expect(ymlIn(envRows.get(name) ?? ''), name).toEqual(files);
    });
  });

  it('never gives a build the local dev manifest key: store packages get their id from the store (ADR-0056)', () => {
    const using = files.filter((f) =>
      readFileSync(path.join(workflowsDir, f), 'utf8').includes('TAPLENS_DEV_MANIFEST_KEY'),
    );
    expect(using).toEqual([]);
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
        'x.yml: job "deploy" must use the fleet runner (RUNNER_EXPRESSIONS.fleet)',
      ]),
    );
  });

  it('flags drifted gate scripts, wrong shells, bad mappings, unpinned actions and missing permissions', () => {
    const wf = {
      file: 'y.yml',
      doc: {
        jobs: {
          a: {
            'runs-on': RUNNER_EXPRESSIONS.fleet,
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

  it('flags a gate that inherits a job or workflow default working-directory', () => {
    const job = (gate: Record<string, unknown>) => ({
      'runs-on': RUNNER_EXPRESSIONS.fleet,
      defaults: { run: { 'working-directory': 'infra' } },
      steps: [{ ...gateStep('TOKEN', { TOKEN: '${{ secrets.TOKEN }}' }), ...gate }],
    });
    const wf = (gate: Record<string, unknown>, workflowDefaults = false) => ({
      file: 'd.yml',
      doc: workflowDefaults
        ? {
            permissions: {},
            defaults: { run: { 'working-directory': 'apps' } },
            jobs: { a: { ...job(gate), defaults: undefined } },
          }
        : { permissions: {}, jobs: { a: job(gate) } },
    });
    expect(checkWorkflow(wf({}), canonical)).toEqual([
      'd.yml: gate in "a" inherits working-directory "infra" — set working-directory: ${{ github.workspace }}',
    ]);
    expect(checkWorkflow(wf({ 'working-directory': 'infra' }), canonical)).toHaveLength(1);
    expect(checkWorkflow(wf({}, true), canonical)).toEqual([
      'd.yml: gate in "a" inherits working-directory "apps" — set working-directory: ${{ github.workspace }}',
    ]);
    expect(checkWorkflow(wf({ 'working-directory': GATE_WORKING_DIRECTORY }), canonical)).toEqual([]);
  });

  it('flags broad secret scope, script injection, unpinned images and floating tool versions', () => {
    const wf = {
      file: 'h.yml',
      doc: {
        permissions: {},
        env: { TOKEN: '${{ secrets.TOKEN }}' },
        jobs: {
          a: {
            'runs-on': RUNNER_EXPRESSIONS.fleet,
            env: { KEY: '${{ secrets.KEY }}' },
            steps: [
              gateStep('TOKEN KEY', { KEY: '${{ secrets.KEY }}' }),
              { name: 'inject', run: 'echo "${{ github.event.pull_request.title }}" ${{ matrix.app }}' },
              { run: 'docker run --rm alpine:3 true' },
              { run: `docker run --rm alpine:3@sha256:${'a'.repeat(64)} true` },
              {
                uses: 'supabase/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13',
                with: { version: 'latest' },
              },
            ],
          },
        },
      },
    };
    expect(checkWorkflow(wf, canonical)).toEqual([
      'h.yml: secrets in workflow-level env (use step env)',
      'h.yml: job "a" has secrets in job-level env (use step env)',
      'h.yml: job "a" step 2 (inject) interpolates ${{ github.event.pull_request.title }} in run (use env)',
      'h.yml: job "a" step 3 runs a container image not pinned by @sha256 digest',
      'h.yml: job "a" step 5 uses version: latest',
    ]);
  });

  it('flags a pnpm cache restored next to release or production credentials', () => {
    const setup = (cache?: string) => ({
      uses: './.github/actions/setup',
      ...(cache ? { with: { cache } } : {}),
    });
    const wf = (file: string, environment?: string) => ({
      file,
      doc: {
        permissions: {},
        jobs: {
          a: {
            'runs-on': RUNNER_EXPRESSIONS.hosted,
            ...(environment ? { environment } : {}),
            steps: [gateStep(''), setup(), setup('false'), setup('true')],
          },
        },
      },
    });
    const flagged = (file: string) => [
      `${file}: job "a" step 2 restores the pnpm cache in a job with credentials (cache: "false")`,
      `${file}: job "a" step 4 restores the pnpm cache in a job with credentials (cache: "false")`,
    ];
    expect(checkWorkflow(wf('release.yml'), canonical)).toEqual(flagged('release.yml'));
    expect(checkWorkflow(wf('other.yml', 'production'), canonical)).toEqual(flagged('other.yml'));
    // Credential-free jobs keep the cache (CI speed).
    const ci = wf('ci.yml');
    ci.doc.jobs.a['runs-on'] = RUNNER_EXPRESSIONS.fleet;
    expect(checkWorkflow(ci, canonical)).toEqual([]);
  });

  it('accepts jobs gated transitively through needs, and keys mapped at workflow level', () => {
    const wf = {
      file: 'z.yml',
      doc: {
        permissions: {},
        env: { SITE: '${{ vars.SITE }}' },
        jobs: {
          pre: {
            'runs-on': RUNNER_EXPRESSIONS.fleet,
            steps: [gateStep('SITE TOKEN', { TOKEN: '${{ secrets.TOKEN }}' })],
          },
          build: {
            'runs-on': RUNNER_EXPRESSIONS.fleet,
            needs: 'pre',
            steps: [{ env: { T: '${{ secrets.TOKEN }}' }, run: 'echo "$T"' }],
          },
          ship: {
            'runs-on': RUNNER_EXPRESSIONS.fleet,
            needs: ['build'],
            steps: [{ env: { S: '${{ vars.SITE }}' }, run: 'echo "$S"' }],
          },
          flag: {
            'runs-on': RUNNER_EXPRESSIONS.fleet,
            if: "vars.ENABLE_BACKEND_DEPLOY == 'true'",
            steps: [{ run: 'true' }],
          },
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
            'runs-on': RUNNER_EXPRESSIONS.fleet,
            steps: [
              {
                ...gateStep('A', {
                  A: '${{ vars.A }}',
                  CONDITIONAL_FLAG: 'ENABLE_SUPABASE',
                  REQUIRED_IF_FLAG: 'B',
                  B: '${{ secrets.B }}',
                }),
              },
              { env: { B: '${{ secrets.B }}', F: '${{ vars.ENABLE_SUPABASE }}' }, run: 'echo "$B" "$F"' },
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

describe('runner routing', () => {
  const job = (runsOn: unknown, file = 'r.yml', id = 'only', extra: Record<string, unknown> = {}) => ({
    file,
    doc: { permissions: {}, jobs: { [id]: { 'runs-on': runsOn, steps: [{ run: 'true' }], ...extra } } },
  });
  const runnerViolations = (wf: ReturnType<typeof job>) =>
    checkWorkflow(wf, canonical).filter((v) => v.includes('runner (RUNNER_EXPRESSIONS'));

  it('accepts the canonical expression of each class', () => {
    expect(runnerViolations(job(RUNNER_EXPRESSIONS.fleet))).toEqual([]);
    expect(runnerViolations(job(RUNNER_EXPRESSIONS.heavy, 'ci.yml', 'e2e'))).toEqual([]);
    expect(runnerViolations(job('ubuntu-latest', 'cd-web.yml', 'deploy'))).toEqual([]);
    expect(runnerViolations(job('ubuntu-latest', 'ci.yml', 'quality-gates'))).toEqual([]);
  });

  it.each([
    ['a hardcoded self-hosted label list', ['self-hosted', 'linux', 'x64']],
    ['GitHub-hosted for a fast CI job', 'ubuntu-latest'],
    ['the heavy lane for a fast job', RUNNER_EXPRESSIONS.heavy],
    ['a variable without fallback', '${{ vars.RUNNER_LABEL }}'],
    ['a missing runs-on', undefined],
  ])('rejects %s on a fleet job', (_name, runsOn) => {
    expect(runnerViolations(job(runsOn))).toEqual([
      'r.yml: job "only" must use the fleet runner (RUNNER_EXPRESSIONS.fleet)',
    ]);
  });

  it('keeps credential-holding jobs off the fleet', () => {
    expect(runnerViolations(job(RUNNER_EXPRESSIONS.fleet, 'infra.yml', 'plan'))).toEqual([
      'infra.yml: job "plan" must use the hosted runner (RUNNER_EXPRESSIONS.hosted)',
    ]);
    // Any job bound to a GitHub environment, in any workflow.
    expect(
      runnerViolations(job(RUNNER_EXPRESSIONS.fleet, 'x.yml', 'ship', { environment: 'production' })),
    ).toEqual(['x.yml: job "ship" must use the hosted runner (RUNNER_EXPRESSIONS.hosted)']);
  });

  it('puts E2E and the benchmark on the heavy lane, Lighthouse on GitHub-hosted', () => {
    expect(runnerViolations(job(RUNNER_EXPRESSIONS.fleet, 'ci.yml', 'e2e'))).toEqual([
      'ci.yml: job "e2e" must use the heavy runner (RUNNER_EXPRESSIONS.heavy)',
    ]);
    expect(runnerViolations(job(RUNNER_EXPRESSIONS.heavy, 'ci.yml', 'quality-gates'))).toEqual([
      'ci.yml: job "quality-gates" must use the hosted runner (RUNNER_EXPRESSIONS.hosted)',
    ]);
  });

  it('routes fork PRs, Dependabot and the kill switch to GitHub-hosted; otherwise group + one label', () => {
    for (const cls of ['fleet', 'heavy'] as const) {
      const expr = RUNNER_EXPRESSIONS[cls];
      expect(expr).toContain('github.event.pull_request.head.repo.fork');
      expect(expr).toContain("github.actor == 'dependabot[bot]'");
      expect(expr).toContain("vars.SELF_HOSTED_RUNNERS == 'false') && 'ubuntu-latest'");
      const json = /fromJSON\('(.+)'\) \}\}$/.exec(expr)?.[1] ?? '';
      expect(JSON.parse(json)).toEqual({
        group: FLEET_GROUP,
        labels: [cls === 'heavy' ? HEAVY_LABEL : 'github-runners'],
      });
    }
    expect(OPTIONAL_KEYS.has('SELF_HOSTED_RUNNERS')).toBe(true);
  });

  it('maps the repository jobs as decided in ADR-0006', () => {
    const classes = Object.fromEntries(
      workflows.flatMap((wf) =>
        Object.entries(wf.doc.jobs ?? {}).map(([id, j]) => [
          `${wf.file}:${id}`,
          runnerClassOf(wf.file, id, j),
        ]),
      ),
    );
    for (const file of HOSTED_WORKFLOWS) {
      for (const [key, cls] of Object.entries(classes))
        if (key.startsWith(`${file}:`)) expect(cls, key).toBe('hosted');
    }
    expect(
      Object.entries(classes)
        .filter(([, c]) => c === 'heavy')
        .map(([k]) => k),
    ).toEqual(Object.entries(HEAVY_JOBS).flatMap(([f, ids]) => ids.map((id) => `${f}:${id}`)));
    for (const key of ['ci.yml:quality', 'ci.yml:preflight', 'config-audit.yml:audit', 'canary.yml:canary'])
      expect(classes[key], key).toBe('fleet');
    // Timing-based gates are unreliable on the shared fleet hosts (Lighthouse benchmarkIndex, perf p99).
    for (const key of ['ci.yml:quality-gates', 'ci.yml:perf']) expect(classes[key], key).toBe('hosted');
    expect(classes['ci.yml:e2e']).toBe('heavy');
  });
});

describe('CI pipeline composition', () => {
  const ci = workflows.find((wf) => wf.file === 'ci.yml');
  const jobs = ci?.doc.jobs ?? {};

  it('"CI passed" waits for every other CI job', () => {
    expect(ci && aggregatorProblems(ci, 'ci-ok')).toEqual([]);
  });

  it('runs the required quality gates', () => {
    for (const id of ['quality', 'perf', 'e2e', 'extension-browsers', 'quality-gates'])
      expect(Object.keys(jobs)).toContain(id);
    expect(matrixValues(jobs['extension-browsers'], 'target')).toEqual(['chrome', 'firefox']);
    expect(matrixValues(jobs.e2e, 'app')).toEqual(['web', 'extension']);
    const webBrowsers = jobs.e2e?.strategy as {
      matrix: { include: Array<{ app: string; browsers: string }> };
    };
    expect(webBrowsers.matrix.include.find((e) => e.app === 'web')?.browsers.split(' ')).toEqual([
      'chromium',
      'firefox',
      'webkit',
    ]);
    const gates = JSON.stringify(jobs['quality-gates']?.steps);
    expect(gates).toContain('pnpm quality');
    expect(gates).toContain('pnpm lighthouse');
    expect(JSON.stringify(jobs['extension-browsers']?.steps)).toContain('lint:firefox');
  });

  it('detects an aggregator that skips jobs or runs conditionally', () => {
    const wf = {
      file: 'a.yml',
      doc: { jobs: { a: {}, b: {}, ok: { needs: ['a', 'ghost'] } } },
    };
    expect(aggregatorProblems(wf, 'ok')).toEqual([
      'a.yml: "ok" must run with if: always()',
      'a.yml: "ok" does not wait for job "b"',
      'a.yml: "ok" needs unknown job "ghost"',
    ]);
    expect(aggregatorProblems(wf, 'missing')).toEqual(['a.yml: missing aggregator job "missing"']);
    expect(matrixValues({ strategy: { matrix: { os: ['x', 'y'] } } }, 'os')).toEqual(['x', 'y']);
    expect(matrixValues(undefined, 'os')).toEqual([]);
  });
});

describe('coverage policy', () => {
  // Filesystem scan (not git): new, not-yet-committed packages are covered too.
  const vitestConfigs = ['apps', 'packages', 'tools']
    .flatMap((group) => readdirSync(path.join(root, group)).map((pkg) => `${group}/${pkg}/vitest.config.ts`))
    .filter((file) => existsSync(path.join(root, file)));

  it('keeps the shared floor at or above 85% lines/functions/statements and 80% branches', () => {
    const source = readFileSync(path.join(root, 'vitest.coverage.ts'), 'utf8');
    expect(floorProblems(source)).toEqual([]);
    expect(parseCoverageFloor(source)).toMatchObject({ lines: 85, branches: 80 });
  });

  it('every unit-test Vitest config enforces the floor', () => {
    expect(vitestConfigs.length).toBeGreaterThanOrEqual(7);
    const problems = vitestConfigs.flatMap((file) =>
      vitestConfigProblems(file, readFileSync(path.join(root, file), 'utf8')),
    );
    expect(problems).toEqual([]);
  });

  it('catches lowered floors and configs that bypass them', () => {
    expect(floorProblems('export const COVERAGE_FLOOR = { lines: 70, branches: 80, functions: 85 }')).toEqual(
      [
        'vitest.coverage.ts: lines floor must be ≥ 85 (found 70)',
        'vitest.coverage.ts: statements floor must be ≥ 85 (found none)',
      ],
    );
    expect(
      vitestConfigProblems('x/vitest.config.ts', 'coverage: { enabled: false, thresholds: { lines: 10 } }'),
    ).toEqual([
      'x/vitest.config.ts: coverage must be enabled (blocking on pnpm test)',
      'x/vitest.config.ts: must import COVERAGE_FLOOR from vitest.coverage.ts',
      'x/vitest.config.ts: thresholds must be COVERAGE_FLOOR (or spread it to raise values)',
    ]);
  });
});
