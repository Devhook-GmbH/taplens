import { gateKeys, gateOf, type Job, MAPPING, type Workflow } from './policy.ts';

/**
 * Configuration audit: which GitHub Secrets/Variables each workflow needs (derived from its
 * fail-fast gates, never from a hand-kept list) versus which ones are configured on GitHub.
 *
 * SECURITY: this module only ever sees key NAMES plus two booleans per variable (empty, "true").
 * Values are reduced to those booleans by `gh --jq` before they reach this process.
 */

export type ConfigKind = 'secret' | 'variable';

export interface RequiredKey {
  readonly name: string;
  readonly kind: ConfigKind;
}

export interface Requirement {
  readonly workflow: string;
  readonly job: string;
  /** GitHub environment the gate job runs in: its secrets/variables are visible to the gate. */
  readonly environment: string | undefined;
  readonly keys: readonly RequiredKey[];
  /** Keys required only when the variable `flag` is "true" (gate CONDITIONAL_FLAG/REQUIRED_IF_FLAG). */
  readonly conditional: { readonly flag: string; readonly keys: readonly RequiredKey[] } | undefined;
  /** Variables compared to 'true' in the job's `if:` — when any is not "true" the job never runs. */
  readonly activation: readonly string[];
}

export interface VariableInfo {
  readonly empty: boolean;
  /** Value is exactly "true" (what the bash gate compares). */
  readonly isTrue: boolean;
  /** Value equals "true" ignoring case (what `if:` expressions compare). */
  readonly isTrueIgnoreCase: boolean;
}

export interface Scope {
  readonly secrets: ReadonlySet<string>;
  readonly variables: ReadonlyMap<string, VariableInfo>;
}

export interface Inventory {
  readonly repo: Scope;
  /** Organization secrets/variables shared with the repository; null when the token cannot read them. */
  readonly org: Scope | null;
  readonly environments: ReadonlyMap<string, Scope>;
}

export type Problem = 'missing' | 'empty' | 'wrong-kind' | 'wrong-scope';

export interface Finding {
  readonly name: string;
  readonly kind: ConfigKind;
  readonly problem: Problem;
  /** Where the key was found instead (environment name, or the other kind). Never a value. */
  readonly hint?: string;
}

export interface JobReport {
  readonly workflow: string;
  readonly job: string;
  readonly environment: string | undefined;
  readonly status: 'ok' | 'fail' | 'dormant';
  readonly checked: number;
  readonly findings: readonly Finding[];
  /** Activation flags that are off (status 'dormant'). */
  readonly inactiveFlags: readonly string[];
}

const ACTIVATION = /\bvars\.([A-Z][A-Z0-9_]*)\s*==\s*'true'/gi;

const environmentOf = (job: Job): string | undefined => {
  const env = job.environment;
  if (typeof env === 'string') return env;
  if (env && typeof env === 'object' && typeof (env as { name?: unknown }).name === 'string') {
    return (env as { name: string }).name;
  }
  return undefined;
};

const words = (value: unknown) => (typeof value === 'string' ? value.split(/\s+/).filter(Boolean) : []);

/** Kind of a gate key, from its `${{ vars.X }}` / `${{ secrets.X }}` mapping (gate env, then workflow env). */
export const kindOf = (
  wf: Workflow,
  gateEnv: Record<string, string> | undefined,
  name: string,
): ConfigKind => {
  const expr = gateEnv?.[name] ?? wf.doc.env?.[name];
  const match = typeof expr === 'string' ? MAPPING.exec(expr) : null;
  if (!match || match[2] !== name) {
    throw new Error(`${wf.file}: gate key ${name} is not mapped to vars.${name}/secrets.${name}`);
  }
  return match[1] === 'secrets' ? 'secret' : 'variable';
};

/** One requirement per fail-fast gate, in workflow/job order. */
export const requirementsOf = (workflows: readonly Workflow[]): Requirement[] =>
  workflows.flatMap((wf) =>
    Object.entries(wf.doc.jobs ?? {}).flatMap(([id, job]): Requirement[] => {
      const gate = gateOf(job);
      if (!gate) return [];
      const toKey = (name: string): RequiredKey => ({ name, kind: kindOf(wf, gate.env, name) });
      const flag = gate.env?.CONDITIONAL_FLAG;
      const conditionalNames = words(gate.env?.REQUIRED_IF_FLAG);
      const conditional =
        flag && conditionalNames.length > 0 ? { flag, keys: conditionalNames.map(toKey) } : undefined;
      // Sanity: the policy module and this one must agree on what the gate checks.
      const all = new Set(gateKeys(gate));
      const keys = words(gate.env?.REQUIRED).map(toKey);
      if (keys.length + conditionalNames.length !== all.size && all.size > 0) {
        throw new Error(`${wf.file}: gate in "${id}" lists a key twice`);
      }
      const activation =
        typeof job.if === 'string'
          ? [...new Set([...job.if.matchAll(ACTIVATION)].map((m) => m[1] ?? ''))]
          : [];
      return [{ workflow: wf.file, job: id, environment: environmentOf(job), keys, conditional, activation }];
    }),
  );

/** Scopes visible to a job, in GitHub precedence order: environment > repository > organization. */
const visibleScopes = (inv: Inventory, environment: string | undefined): Scope[] => {
  const scopes: Scope[] = [];
  const envScope = environment ? inv.environments.get(environment) : undefined;
  if (envScope) scopes.push(envScope);
  scopes.push(inv.repo);
  if (inv.org) scopes.push(inv.org);
  return scopes;
};

const variableIn = (scopes: readonly Scope[], name: string): VariableInfo | undefined => {
  for (const scope of scopes) {
    const info = scope.variables.get(name);
    if (info) return info;
  }
  return undefined;
};

const has = (scope: Scope, key: RequiredKey) =>
  key.kind === 'secret' ? scope.secrets.has(key.name) : scope.variables.has(key.name);

const checkKey = (inv: Inventory, environment: string | undefined, key: RequiredKey): Finding | undefined => {
  const scopes = visibleScopes(inv, environment);
  if (key.kind === 'variable') {
    const info = variableIn(scopes, key.name);
    if (info) return info.empty ? { ...key, problem: 'empty' } : undefined;
  } else if (scopes.some((scope) => has(scope, key))) {
    return undefined;
  }
  const other: ConfigKind = key.kind === 'secret' ? 'variable' : 'secret';
  if (scopes.some((scope) => has(scope, { name: key.name, kind: other }))) {
    return { ...key, problem: 'wrong-kind', hint: other };
  }
  const elsewhere = [...inv.environments].filter(([name, scope]) => name !== environment && has(scope, key));
  if (elsewhere.length > 0) {
    return { ...key, problem: 'wrong-scope', hint: elsewhere.map(([name]) => name).join(', ') };
  }
  return { ...key, problem: 'missing' };
};

export const audit = (requirements: readonly Requirement[], inv: Inventory): JobReport[] =>
  requirements.map((req) => {
    const scopes = visibleScopes(inv, req.environment);
    const base = { workflow: req.workflow, job: req.job, environment: req.environment };
    const inactiveFlags = req.activation.filter((flag) => !variableIn(scopes, flag)?.isTrueIgnoreCase);
    if (inactiveFlags.length > 0) {
      return { ...base, status: 'dormant', checked: 0, findings: [], inactiveFlags };
    }
    const keys = [...req.keys];
    if (req.conditional && variableIn(scopes, req.conditional.flag)?.isTrue)
      keys.push(...req.conditional.keys);
    const findings = keys.flatMap((key) => checkKey(inv, req.environment, key) ?? []);
    return {
      ...base,
      status: findings.length > 0 ? 'fail' : 'ok',
      checked: keys.length,
      findings,
      inactiveFlags: [],
    };
  });

const LABEL: Record<ConfigKind, string> = { secret: 'Secret', variable: 'Variable' };

export const describeFinding = (f: Finding, environment: string | undefined): string => {
  const what = `${f.name} (${LABEL[f.kind]})`;
  switch (f.problem) {
    case 'missing':
      return `${what} is not set${environment ? ` (repository, organization or environment "${environment}")` : ' at repository or organization level'}`;
    case 'empty':
      return `${what} is set but empty`;
    case 'wrong-kind':
      return `${what} exists as a ${LABEL[f.hint as ConfigKind]} — it must be a ${LABEL[f.kind]}`;
    case 'wrong-scope':
      return `${what} exists only in environment "${f.hint}", which this job cannot see — define it at repository level${environment ? ` or in "${environment}"` : ''}`;
  }
};

/** Human-readable report. `annotations` emits GitHub Actions `::error` lines. Names only, never values. */
export const formatReport = (reports: readonly JobReport[], annotations: boolean): string[] => {
  const lines: string[] = [];
  for (const r of reports) {
    const where = `${r.workflow} › ${r.job}${r.environment ? ` [env: ${r.environment}]` : ''}`;
    if (r.status === 'dormant') {
      lines.push(`○ ${where}: skipped — disabled by ${r.inactiveFlags.join(', ')} ≠ true`);
    } else if (r.status === 'ok') {
      lines.push(`✓ ${where}: ${r.checked} keys present`);
    } else {
      lines.push(`✗ ${where}: ${r.findings.length} of ${r.checked} keys not usable`);
      for (const f of r.findings) {
        const text = describeFinding(f, r.environment);
        lines.push(
          annotations ? `::error title=Missing configuration (${r.workflow})::${text}` : `    • ${text}`,
        );
      }
    }
  }
  return lines;
};

/** Workflows whose requirements to check (`--workflow` filter); unknown names are an error. */
export const selectWorkflows = (all: readonly Workflow[], wanted: readonly string[]): Workflow[] => {
  if (wanted.length === 0) return [...all];
  const known = new Set(all.map((wf) => wf.file));
  const unknown = wanted.filter((w) => !known.has(w));
  if (unknown.length > 0) throw new Error(`unknown workflow(s): ${unknown.join(', ')}`);
  return all.filter((wf) => wanted.includes(wf.file));
};

// ── Inventory from the GitHub REST API via the `gh` CLI ─────────────────────────────────────────

/** Runs `gh` with arguments (no shell) and resolves stdout; rejects on non-zero exit. */
export type GhRunner = (args: readonly string[]) => Promise<string>;

/**
 * One-line reason of a failed `gh` call, from its stderr (`gh: <GitHub message> (HTTP <status>)`),
 * so a log says *why* (401/403/404) and not only which command. GitHub error bodies never contain
 * secret values; the line is still capped.
 */
export const ghFailureReason = (stderr: unknown): string => {
  const lines = typeof stderr === 'string' ? stderr.split('\n').map((l) => l.trim()) : [];
  const line = lines.find((l) => l.startsWith('gh: ') || /\bHTTP \d{3}\b/.test(l)) ?? lines.find(Boolean);
  return line ? line.replace(/^gh: /, '').slice(0, 200) : 'gh failed without a message';
};

const lines = (out: string) =>
  out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** jq that turns each variable into `name<TAB>empty<TAB>isTrue<TAB>isTrueIgnoreCase` — values stay in gh. */
export const VARIABLES_JQ =
  '.variables[] | [.name, (.value | length == 0), (.value == "true"), ((.value | ascii_downcase) == "true")] | @tsv';

export const parseVariables = (out: string): Map<string, VariableInfo> =>
  new Map(
    lines(out).map((line) => {
      const [name = '', empty, isTrue, isTrueIgnoreCase] = line.split('\t');
      return [
        name,
        { empty: empty === 'true', isTrue: isTrue === 'true', isTrueIgnoreCase: isTrueIgnoreCase === 'true' },
      ];
    }),
  );

const fetchScope = async (
  gh: GhRunner,
  base: string,
  secretsPath: string,
  variablesPath: string,
): Promise<Scope> => {
  const [secrets, variables] = await Promise.all([
    gh(['api', '--paginate', `${base}/${secretsPath}`, '--jq', '.secrets[].name']),
    gh(['api', '--paginate', `${base}/${variablesPath}`, '--jq', VARIABLES_JQ]),
  ]);
  return { secrets: new Set(lines(secrets)), variables: parseVariables(variables) };
};

export const fetchInventory = async (
  gh: GhRunner,
  repo: string,
  warn: (message: string) => void,
): Promise<Inventory> => {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('repository must be in the form owner/name');
  const base = `repos/${repo}`;
  const repoScope = await fetchScope(gh, base, 'actions/secrets', 'actions/variables').catch(
    (error: unknown) => {
      throw new Error(
        'cannot list repository Secrets/Variables — the token needs read access to "Secrets", "Variables" ' +
          `and "Environments" (${error instanceof Error ? error.message.split('\n')[0] : 'gh failed'})`,
      );
    },
  );
  const org = await fetchScope(
    gh,
    base,
    'actions/organization-secrets',
    'actions/organization-variables',
  ).catch(() => {
    warn(
      'organization-level Secrets/Variables are not readable with this token: only repository and environments are checked',
    );
    return null;
  });
  const names = lines(
    await gh(['api', '--paginate', `${base}/environments`, '--jq', '.environments[].name']),
  );
  const environments = new Map(
    await Promise.all(
      names.map(async (name) => {
        const env = `${base}/environments/${encodeURIComponent(name)}`;
        return [name, await fetchScope(gh, env, 'secrets', 'variables')] as const;
      }),
    ),
  );
  return { repo: repoScope, org, environments };
};
