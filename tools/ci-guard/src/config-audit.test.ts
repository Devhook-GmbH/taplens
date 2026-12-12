import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  audit,
  fetchInventory,
  formatReport,
  type GhRunner,
  ghFailureReason,
  type Inventory,
  kindOf,
  parseVariables,
  requirementsOf,
  type Scope,
  selectWorkflows,
  VARIABLES_JQ,
  type VariableInfo,
} from './config-audit.ts';
import { configRefs, GATE_STEP_NAME, OPTIONAL_KEYS, parseWorkflow, type Workflow } from './policy.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const workflowsDir = path.join(root, '.github/workflows');
const workflows = readdirSync(workflowsDir)
  .filter((f) => /\.ya?ml$/.test(f))
  .map((f) => parseWorkflow(f, readFileSync(path.join(workflowsDir, f), 'utf8')));

const v = (value: string): VariableInfo => ({
  empty: value.length === 0,
  isTrue: value === 'true',
  isTrueIgnoreCase: value.toLowerCase() === 'true',
});
const scope = (secrets: string[] = [], variables: Record<string, string> = {}): Scope => ({
  secrets: new Set(secrets),
  variables: new Map(Object.entries(variables).map(([k, value]) => [k, v(value)])),
});
const inventory = (
  repo: Scope,
  environments: Record<string, Scope> = {},
  org: Scope | null = scope(),
): Inventory => ({
  repo,
  org,
  environments: new Map(Object.entries(environments)),
});

const gate = (env: Record<string, string>) => ({ name: GATE_STEP_NAME, shell: 'bash', env, run: '' });
const wf = (jobs: Record<string, unknown>, env?: Record<string, string>): Workflow => {
  const doc: Workflow['doc'] = { permissions: {}, jobs: jobs as NonNullable<Workflow['doc']['jobs']> };
  if (env) doc.env = env;
  return { file: 'w.yml', doc };
};

describe('requirements derived from the repository workflows', () => {
  const requirements = requirementsOf(workflows);

  it('covers every non-optional key the workflows reference, with the kind they use', () => {
    const required = new Map(
      requirements.flatMap((r) => [...r.keys, ...(r.conditional?.keys ?? [])]).map((k) => [k.name, k.kind]),
    );
    for (const w of workflows) {
      const text = JSON.stringify(w.doc);
      for (const key of configRefs(w.doc)) {
        if (OPTIONAL_KEYS.has(key)) continue;
        expect(required.has(key), `${w.file}: ${key}`).toBe(true);
        const kind = new RegExp(`secrets\\.${key}\\b`).test(text) ? 'secret' : 'variable';
        expect(required.get(key), key).toBe(kind);
      }
    }
  });

  it('models environments, feature flags and activation conditions', () => {
    const by = (file: string, job: string) => requirements.find((r) => r.workflow === file && r.job === job);
    expect(by('cd-web.yml', 'deploy')?.environment).toBe('production');
    expect(by('cd-backend.yml', 'deploy')?.activation).toEqual(['ENABLE_BACKEND_DEPLOY']);
    expect(by('infra.yml', 'plan')?.conditional?.flag).toBe('ENABLE_SUPABASE');
    expect(by('ci.yml', 'preflight')?.environment).toBeUndefined();
  });

  it('reports a fully configured repository as ok, and a blank one as failing (dormant jobs skipped)', () => {
    const all = requirements.flatMap((r) => [...r.keys, ...(r.conditional?.keys ?? [])]);
    const full = inventory(
      scope(
        all.filter((k) => k.kind === 'secret').map((k) => k.name),
        Object.fromEntries(all.filter((k) => k.kind === 'variable').map((k) => [k.name, 'x'])),
      ),
    );
    expect(audit(requirements, full).filter((r) => r.status === 'fail')).toEqual([]);

    const empty = audit(requirements, inventory(scope()));
    expect(empty.find((r) => r.workflow === 'cd-backend.yml')?.status).toBe('dormant');
    expect(empty.find((r) => r.workflow === 'ci.yml')?.status).toBe('fail');
  });
});

describe('audit', () => {
  const workflow = wf(
    {
      build: {
        steps: [gate({ REQUIRED: 'TOKEN SITE', TOKEN: '${{ secrets.TOKEN }}' })],
      },
      deploy: {
        environment: { name: 'production', url: 'x' },
        if: "vars.ENABLE_DEPLOY == 'true' && github.ref == 'refs/heads/main'",
        steps: [
          gate({
            REQUIRED: 'TOKEN',
            TOKEN: '${{ secrets.TOKEN }}',
            CONDITIONAL_FLAG: 'ENABLE_DB',
            REQUIRED_IF_FLAG: 'DB_PASSWORD',
            DB_PASSWORD: '${{ secrets.DB_PASSWORD }}',
          }),
        ],
      },
      lint: { steps: [{ run: 'true' }] },
    },
    { SITE: '${{ vars.SITE }}' },
  );
  const reqs = requirementsOf([workflow]);

  it('derives kinds from gate or workflow-level mappings', () => {
    expect(reqs.map((r) => [r.job, r.keys, r.environment, r.activation])).toEqual([
      [
        'build',
        [
          { name: 'TOKEN', kind: 'secret' },
          { name: 'SITE', kind: 'variable' },
        ],
        undefined,
        [],
      ],
      ['deploy', [{ name: 'TOKEN', kind: 'secret' }], 'production', ['ENABLE_DEPLOY']],
    ]);
  });

  it('accepts keys from the repository, the organization or the job environment', () => {
    const inv = inventory(
      scope([], { SITE: 'x', ENABLE_DEPLOY: 'TRUE' }),
      { production: scope(['TOKEN']) },
      scope(['TOKEN']),
    );
    expect(audit(reqs, inv).map((r) => r.status)).toEqual(['ok', 'ok']);
  });

  it('flags wrong kind, wrong scope, empty values and missing keys — names only', () => {
    const inv = inventory(scope([], { TOKEN: 'x', SITE: '', ENABLE_DEPLOY: 'true', ENABLE_DB: 'true' }), {
      staging: scope(['DB_PASSWORD']),
    });
    const [build, deploy] = audit(reqs, inv);
    expect(build?.findings.map((f) => [f.name, f.problem, f.hint])).toEqual([
      ['TOKEN', 'wrong-kind', 'variable'],
      ['SITE', 'empty', undefined],
    ]);
    expect(deploy?.findings.map((f) => [f.name, f.problem, f.hint])).toEqual([
      ['TOKEN', 'wrong-kind', 'variable'],
      ['DB_PASSWORD', 'wrong-scope', 'staging'],
    ]);
    const text = formatReport(audit(reqs, inv), false).join('\n');
    expect(text).toContain('TOKEN (Secret) exists as a Variable');
    expect(text).toContain('SITE (Variable) is set but empty');
    expect(text).toContain('only in environment "staging"');
    expect(text).toContain('or in "production"');
    const missing = formatReport(audit(reqs, inventory(scope([], { ENABLE_DEPLOY: 'true' }))), true);
    expect(missing).toContain(
      '::error title=Missing configuration (w.yml)::TOKEN (Secret) is not set at repository or organization level',
    );
    expect(missing.join('\n')).toContain('organization or environment "production"');
  });

  it('marks jobs disabled by a flag as dormant and enforces conditional keys only when the flag is exactly "true"', () => {
    const off = audit(reqs, inventory(scope(['TOKEN'], { SITE: 'x' })));
    expect(off.map((r) => r.status)).toEqual(['ok', 'dormant']);
    expect(formatReport(off, false)).toEqual([
      '✓ w.yml › build: 2 keys present',
      '○ w.yml › deploy [env: production]: skipped — disabled by ENABLE_DEPLOY ≠ true',
    ]);
    const upper = audit(
      reqs,
      inventory(scope(['TOKEN'], { SITE: 'x', ENABLE_DEPLOY: 'true', ENABLE_DB: 'TRUE' })),
    );
    expect(upper[1]?.checked).toBe(1);
    expect(formatReport(upper, false)[1]).toBe('✓ w.yml › deploy [env: production]: 1 keys present');
  });

  it('rejects gates whose keys are unmapped or duplicated, and unknown workflow filters', () => {
    expect(() => kindOf(wf({}), { X: '${{ vars.Y }}' }, 'X')).toThrow(/not mapped/);
    expect(() => kindOf(wf({}), undefined, 'X')).toThrow(/not mapped/);
    expect(() =>
      requirementsOf([wf({ a: { steps: [gate({ REQUIRED: 'A A', A: '${{ vars.A }}' })] } })]),
    ).toThrow(/twice/);
    expect(selectWorkflows(workflows, []).length).toBe(workflows.length);
    expect(selectWorkflows(workflows, ['ci.yml']).map((w) => w.file)).toEqual(['ci.yml']);
    expect(() => selectWorkflows(workflows, ['nope.yml'])).toThrow(/nope\.yml/);
  });
});

describe('inventory from gh', () => {
  const responses: Record<string, string> = {
    'repos/o/r/actions/secrets': 'TOKEN\n',
    'repos/o/r/actions/variables': 'SITE\tfalse\tfalse\tfalse\nFLAG\tfalse\tfalse\ttrue\n',
    'repos/o/r/environments': 'production\n',
    'repos/o/r/environments/production/secrets': 'DEPLOY_KEY\n',
    'repos/o/r/environments/production/variables': '',
  };
  const calls: string[][] = [];
  const gh: GhRunner = async (args) => {
    calls.push([...args]);
    const out = responses[args[2] ?? ''];
    if (out === undefined) throw new Error('HTTP 403: Resource not accessible');
    return out;
  };

  it('collects names and flag booleans only, tolerating an unreadable organization scope', async () => {
    const warnings: string[] = [];
    const inv = await fetchInventory(gh, 'o/r', (m) => warnings.push(m));
    expect([...inv.repo.secrets]).toEqual(['TOKEN']);
    expect(inv.repo.variables.get('FLAG')).toEqual({ empty: false, isTrue: false, isTrueIgnoreCase: true });
    expect([...(inv.environments.get('production')?.secrets ?? [])]).toEqual(['DEPLOY_KEY']);
    expect(inv.org).toBeNull();
    expect(warnings).toHaveLength(1);
    // Variable values never leave gh: every variables call reduces them with the jq filter.
    for (const call of calls.filter((c) => c[2]?.endsWith('variables')))
      expect(call.at(-1)).toBe(VARIABLES_JQ);
  });

  it('fails with an actionable message when repository settings cannot be listed', async () => {
    await expect(
      fetchInventory(
        async () => Promise.reject(new Error('HTTP 403')),
        'o/r',
        () => {},
      ),
    ).rejects.toThrow(/needs read access to "Secrets"/);
    await expect(
      fetchInventory(
        async () => Promise.reject('x'),
        'o/r',
        () => {},
      ),
    ).rejects.toThrow(/gh failed/);
    await expect(fetchInventory(gh, 'not a repo', () => {})).rejects.toThrow(/owner\/name/);
  });

  it('parses tab-separated variable flags', () => {
    expect(parseVariables('A\ttrue\tfalse\tfalse\n\n')).toEqual(
      new Map([['A', { empty: true, isTrue: false, isTrueIgnoreCase: false }]]),
    );
  });
});

describe('ghFailureReason', () => {
  it('extracts the GitHub reason and status from gh stderr', () => {
    expect(
      ghFailureReason(
        'gh: Resource not accessible by personal access token (HTTP 403)\n{\n  "message": "x"\n}',
      ),
    ).toBe('Resource not accessible by personal access token (HTTP 403)');
  });

  it('accepts the GraphQL error format and otherwise the first non-empty line', () => {
    expect(
      ghFailureReason('HTTP 401: Bad credentials (https://api.github.com/graphql)\nTry authenticating'),
    ).toBe('HTTP 401: Bad credentials (https://api.github.com/graphql)');
    expect(ghFailureReason('\nsomething odd\n')).toBe('something odd');
  });

  it('falls back when stderr has no gh line or is not a string', () => {
    expect(ghFailureReason('')).toBe('gh failed without a message');
    expect(ghFailureReason(undefined)).toBe('gh failed without a message');
    expect(ghFailureReason(`gh: ${'x'.repeat(500)}`)).toHaveLength(200);
  });
});
