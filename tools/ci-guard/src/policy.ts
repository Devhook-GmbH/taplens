import { parse } from 'yaml';

export const GATE_STEP_NAME = 'Fail-fast — required configuration';
/** Where a gate runs when its job sets a default working-directory (the gate precedes checkout). */
export const GATE_WORKING_DIRECTORY = '${{ github.workspace }}';

/** Keys that may legitimately be empty (feature flags, optional legal fields, dry-run switches). */
export const OPTIONAL_KEYS: ReadonlySet<string> = new Set([
  'PUBLIC_COMPANY_REA',
  'PUBLIC_COMPANY_SHARE_CAPITAL',
  'CHROME_PUBLISH_TYPE',
  'RELEASE_EMAIL_DRY_RUN',
  'ENABLE_SUPABASE',
  'ENABLE_BACKEND_DEPLOY',
  'EMAIL_DNS_RECORDS_JSON',
  // Has a safe fallback (self-hosted labels) baked into RUNNER_EXPRESSION.
  'RUNNER_LABEL',
]);

/**
 * The only accepted `runs-on` value. Resolution order:
 *  1. pull requests from forks → GitHub-hosted (untrusted code never reaches our self-hosted fleet);
 *  2. `vars.RUNNER_LABEL` (JSON: a label array, or "ubuntu-latest" to fall back to GitHub-hosted);
 *  3. default self-hosted labels.
 */
export const DEFAULT_RUNNER_LABELS = ['self-hosted', 'linux', 'x64'] as const;
export const RUNNER_EXPRESSION =
  `\${{ fromJSON(github.event.pull_request.head.repo.fork && '"ubuntu-latest"' || ` +
  `vars.RUNNER_LABEL || '${JSON.stringify(DEFAULT_RUNNER_LABELS)}') }}`;

type Dict = Record<string, unknown>;
export interface Step extends Dict {
  name?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
}
export interface Job extends Dict {
  'runs-on'?: unknown;
  needs?: string | string[];
  steps?: Step[];
}
export interface Workflow {
  readonly file: string;
  readonly doc: Dict & { env?: Record<string, string>; jobs?: Record<string, Job>; permissions?: unknown };
}

export const parseWorkflow = (file: string, text: string): Workflow => {
  const doc = parse(text, { uniqueKeys: true, strict: true }) as Workflow['doc'] | null;
  if (!doc || typeof doc !== 'object') throw new Error(`${file}: empty or non-object workflow`);
  return { file, doc };
};

/** `${{ vars.X }}` / `${{ secrets.X }}` — the whole value, nothing else. */
export const MAPPING = /^\$\{\{\s*(vars|secrets)\.([A-Z][A-Z0-9_]*)\s*\}\}$/;

const REF = /\b(vars|secrets)\.([A-Z][A-Z0-9_]*)\b/g;

/** Every `vars.X` / `secrets.X` key referenced anywhere inside a value. */
export const configRefs = (value: unknown): Set<string> => {
  const keys = new Set<string>();
  for (const [, , key] of JSON.stringify(value ?? null).matchAll(REF)) {
    if (key && key !== 'GITHUB_TOKEN') keys.add(key);
  }
  return keys;
};

export const gateOf = (job: Job): Step | undefined => {
  const first = job.steps?.[0];
  return first?.name === GATE_STEP_NAME ? first : undefined;
};

const words = (value: unknown) => (typeof value === 'string' ? value.split(/\s+/).filter(Boolean) : []);

export const gateKeys = (gate: Step): string[] => [
  ...words(gate.env?.REQUIRED),
  ...words(gate.env?.REQUIRED_IF_FLAG),
];

const needsOf = (job: Job): string[] => (Array.isArray(job.needs) ? job.needs : job.needs ? [job.needs] : []);

/** A job is gated if its first step is the gate, or if it (transitively) needs a gated job. */
export const isGated = (jobs: Record<string, Job>, id: string, seen = new Set<string>()): boolean => {
  const job = jobs[id];
  if (!job || seen.has(id)) return false;
  seen.add(id);
  return gateOf(job) !== undefined || needsOf(job).some((dep) => isGated(jobs, dep, seen));
};

/** Returns human-readable policy violations for one workflow (empty array = compliant). */
export const checkWorkflow = (wf: Workflow, canonicalGateScript: string): string[] => {
  const violations: string[] = [];
  const jobs = wf.doc.jobs ?? {};
  if (wf.doc.permissions === undefined) violations.push(`${wf.file}: missing top-level permissions`);
  if (Object.keys(jobs).length === 0) violations.push(`${wf.file}: no jobs`);

  const gates = Object.entries(jobs).flatMap(([id, job]) => {
    const gate = gateOf(job);
    return gate ? [{ id, gate }] : [];
  });
  if (gates.length === 0) violations.push(`${wf.file}: no fail-fast configuration gate`);

  // 1. Every job that references configuration must be gated before doing anything else.
  for (const [id, job] of Object.entries(jobs)) {
    const ownRefs = [...configRefs({ ...job, if: undefined })].filter((k) => !OPTIONAL_KEYS.has(k));
    if (ownRefs.length > 0 && !isGated(jobs, id)) {
      violations.push(`${wf.file}: job "${id}" uses ${ownRefs.join(', ')} but is not behind the gate`);
    }
  }

  // 2. Gates must cover every required key the workflow references.
  const covered = new Set(gates.flatMap(({ gate }) => gateKeys(gate)));
  const referenced = [...configRefs(wf.doc)].filter((k) => !OPTIONAL_KEYS.has(k));
  for (const key of referenced) {
    if (!covered.has(key)) violations.push(`${wf.file}: ${key} is used but not checked by the gate`);
  }

  // 3. Each gate runs the canonical script and maps every key to the GitHub setting of the same name.
  for (const { id, gate } of gates) {
    if (gate.run !== canonicalGateScript)
      violations.push(`${wf.file}: gate in "${id}" differs from require-config.sh`);
    if (gate.shell !== 'bash') violations.push(`${wf.file}: gate in "${id}" must use shell: bash`);
    // The gate runs before checkout: a default working-directory inside the repository does not
    // exist yet and the runner fails to start bash. The gate must pin the (always present) workspace.
    const job = jobs[id] as Job & { defaults?: { run?: { 'working-directory'?: unknown } } };
    const inheritedDir =
      job.defaults?.run?.['working-directory'] ??
      (wf.doc.defaults as { run?: { 'working-directory'?: unknown } } | undefined)?.run?.[
        'working-directory'
      ];
    if (inheritedDir !== undefined && gate['working-directory'] !== GATE_WORKING_DIRECTORY)
      violations.push(
        `${wf.file}: gate in "${id}" inherits working-directory "${String(inheritedDir)}" — set working-directory: ${GATE_WORKING_DIRECTORY}`,
      );
    for (const key of gateKeys(gate)) {
      const expr = gate.env?.[key] ?? wf.doc.env?.[key];
      const ok = typeof expr === 'string' && MAPPING.exec(expr)?.[2] === key;
      if (!ok)
        violations.push(`${wf.file}: gate in "${id}" does not map ${key} to vars.${key}/secrets.${key}`);
    }
  }

  // 4. Runner selection is centralised: no hardcoded labels, fork PRs never land on self-hosted runners.
  for (const [id, job] of Object.entries(jobs)) {
    if (job['runs-on'] !== RUNNER_EXPRESSION)
      violations.push(`${wf.file}: job "${id}" must use the configurable runner (RUNNER_EXPRESSION)`);
  }

  // 5. Supply chain: third-party actions pinned to a full commit SHA.
  for (const [id, job] of Object.entries(jobs)) {
    for (const step of job.steps ?? []) {
      const uses = step.uses;
      if (uses && !uses.startsWith('./') && !uses.startsWith('docker://') && !/@[0-9a-f]{40}$/.test(uses)) {
        violations.push(`${wf.file}: job "${id}" uses unpinned action ${uses}`);
      }
    }
  }
  // 6. Least privilege: secrets are passed to the step that needs them, never to a whole workflow/job.
  const hasSecret = (env: unknown) => JSON.stringify(env ?? {}).includes('secrets.');
  if (hasSecret(wf.doc.env)) violations.push(`${wf.file}: secrets in workflow-level env (use step env)`);
  for (const [id, job] of Object.entries(jobs)) {
    if (hasSecret(job.env))
      violations.push(`${wf.file}: job "${id}" has secrets in job-level env (use step env)`);
  }

  for (const [id, job] of Object.entries(jobs)) {
    for (const [index, step] of (job.steps ?? []).entries()) {
      const where = `${wf.file}: job "${id}" step ${index + 1}${step.name ? ` (${step.name})` : ''}`;
      // 7. Script injection: expressions are expanded before the shell parses the script, so values
      //    reach run: only through env. `matrix.*` is a static literal of the workflow itself.
      if (typeof step.run === 'string') {
        const expressions = step.run.match(/\$\{\{[^}]*\}\}/g) ?? [];
        const unsafe = expressions.filter((e) => !/^\$\{\{\s*matrix\.[\w-]+\s*\}\}$/.test(e));
        if (unsafe.length > 0) violations.push(`${where} interpolates ${unsafe.join(', ')} in run (use env)`);
        // 8. Container images used by scripts are immutable: pinned by digest.
        const runs = step.run.match(/\bdocker run\b/g)?.length ?? 0;
        const pinned = step.run.match(/@sha256:[0-9a-f]{64}\b/g)?.length ?? 0;
        if (runs > pinned) violations.push(`${where} runs a container image not pinned by @sha256 digest`);
      }
      // 9. Tools installed by actions are pinned too: no floating "latest".
      for (const [input, value] of Object.entries((step.with as Record<string, unknown> | undefined) ?? {})) {
        if (String(value).trim().toLowerCase() === 'latest')
          violations.push(`${where} uses ${input}: latest`);
      }
    }
  }
  return violations;
};

/** The single required status check must wait for every other job of its workflow. */
export const aggregatorProblems = (wf: Workflow, aggregatorId: string): string[] => {
  const jobs = wf.doc.jobs ?? {};
  const aggregator = jobs[aggregatorId];
  if (!aggregator) return [`${wf.file}: missing aggregator job "${aggregatorId}"`];
  const problems: string[] = [];
  if (aggregator.if !== 'always()') problems.push(`${wf.file}: "${aggregatorId}" must run with if: always()`);
  const needs = new Set(needsOf(aggregator));
  for (const id of Object.keys(jobs)) {
    if (id !== aggregatorId && !needs.has(id))
      problems.push(`${wf.file}: "${aggregatorId}" does not wait for job "${id}"`);
  }
  for (const id of needs) {
    if (!jobs[id]) problems.push(`${wf.file}: "${aggregatorId}" needs unknown job "${id}"`);
  }
  return problems;
};

/** Values of a matrix dimension, from either a plain list or `include` entries. */
export const matrixValues = (job: Job | undefined, key: string): string[] => {
  const matrix = (job?.strategy as { matrix?: Record<string, unknown> } | undefined)?.matrix ?? {};
  const plain = matrix[key];
  if (Array.isArray(plain)) return plain.map(String);
  const include = matrix.include;
  return Array.isArray(include)
    ? include.flatMap((entry) =>
        entry && typeof entry === 'object' && key in entry ? [String((entry as Dict)[key])] : [],
      )
    : [];
};
