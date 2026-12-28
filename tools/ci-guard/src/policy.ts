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
  // Optional account + cloud sync (ADR-0017): unset means off everywhere.
  'ENABLE_ACCOUNT_SYNC',
  // Public source repository link on the landing: unset means the open-source mention stays hidden.
  'PUBLIC_SOURCE_REPO_URL',
  // Firefox Add-ons submission (release.yml › publish-firefox): unset means the job never runs.
  'ENABLE_AMO_SUBMIT',
  // Microsoft Edge Add-ons submission (release.yml › publish-edge): unset means the job never runs.
  'ENABLE_EDGE_SUBMIT',
  // Kill switch for the fleet: unset (or anything but "false") means self-hosted.
  'SELF_HOSTED_RUNNERS',
  // Licensed metagame feed (update-metagame.yml, ADR-0019): unset means the curated source in Git.
  'METAGAME_SOURCE_URL',
  // Devhook Pulse maintenance window around deploys (.github/actions/pulse-maintenance): fails open,
  // unset means the deploy runs without a window.
  'PULSE_API_KEY',
  'PULSE_MCP_URL',
  'PULSE_WEB_MONITOR_IDS',
  'PULSE_BACKEND_MONITOR_IDS',
  // Nightly DB backup + GDPR retention watchdog (backup.yml, ADR-0057): unset means both jobs are
  // dormant; their Pulse heartbeats fail open (a notice, no ping) until the ingest URLs are set.
  'ENABLE_DB_BACKUP',
  'PULSE_BACKUP_HEARTBEAT_URL',
  'PULSE_RETENTION_HEARTBEAT_URL',
  // Pulse monitors as code (monitoring.yml, ADR-0057): unset means the reconciler never runs.
  'ENABLE_PULSE_RECONCILE',
  // Dependency review on PRs (ci.yml): needs GitHub Code Security on a private repo; unset = skipped.
  'ENABLE_DEPENDENCY_REVIEW',
  // Read-only metrics endpoint (cd-backend.yml, ADR-0065): unset means the function answers 404 and
  // METRICS_BEARER_TOKEN is not required.
  'ENABLE_METRICS_ENDPOINT',
]);

/**
 * Runner routing (ADR-0006, aligned with the org fleet rules in Devhook-GmbH/infra-runners).
 *  - hosted: ephemeral GitHub-hosted runners for every job of a workflow that holds production or
 *    infrastructure credentials, and for any job bound to a GitHub environment.
 *  - fleet / heavy: the self-hosted fleet (runner group + label, so a job never lands on an unrelated
 *    self-hosted runner). Heavy jobs (E2E, Lighthouse) take the admission-gated heavy lane.
 *    Fork PRs and Dependabot runs fall back to GitHub-hosted; `vars.SELF_HOSTED_RUNNERS == 'false'`
 *    is the kill switch that sends every fleet job back to GitHub-hosted without a commit.
 */
export const FLEET_GROUP = 'github-runners';
export const FLEET_LABEL = 'github-runners';
export const HEAVY_LABEL = 'github-runners-heavy';
const fleetExpression = (label: string) =>
  `\${{ (github.event.pull_request.head.repo.fork || github.actor == 'dependabot[bot]' || ` +
  `vars.SELF_HOSTED_RUNNERS == 'false') && 'ubuntu-latest' || ` +
  `fromJSON('${JSON.stringify({ group: FLEET_GROUP, labels: [label] })}') }}`;

export type RunnerClass = 'hosted' | 'fleet' | 'heavy';
export const RUNNER_EXPRESSIONS: Readonly<Record<RunnerClass, string>> = {
  hosted: 'ubuntu-latest',
  fleet: fleetExpression(FLEET_LABEL),
  heavy: fleetExpression(HEAVY_LABEL),
};
/** Workflows whose jobs hold production/infrastructure credentials: GitHub-hosted only. */
export const HOSTED_WORKFLOWS: ReadonlySet<string> = new Set([
  'backup.yml',
  'cd-backend.yml',
  'cd-web.yml',
  'infra.yml',
  'monitoring.yml',
  'release.yml',
]);
/** Jobs on the heavy lane (at most RUNNER_HEAVY_SLOTS run at once across the org): cross-browser E2E. */
export const HEAVY_JOBS: Readonly<Record<string, readonly string[]>> = { 'ci.yml': ['e2e'] };
/**
 * Credential-free jobs that still run GitHub-hosted because their gates are timing-based:
 * - `quality-gates`: Lighthouse scores are only valid with benchmarkIndex ≥ 1000 (Lighthouse's own
 *   threshold); the fleet's heavy slots measured 369–916.
 * - `perf`: the wall-clock p99 budget; on the heavy lane the median doubled versus local and a single
 *   event stalled for 474 ms with no co-scheduled job of ours, so the host cannot time it reliably.
 */
export const HOSTED_JOBS: Readonly<Record<string, readonly string[]>> = {
  'ci.yml': ['quality-gates', 'perf'],
};

export const SETUP_ACTION = './.github/actions/setup';

/** Release/deploy workflows and environment-bound jobs hold credentials; timing-only hosted jobs do not. */
export const holdsCredentials = (file: string, job: Job): boolean =>
  HOSTED_WORKFLOWS.has(file) || job.environment !== undefined;

/** The runner class a job must use. */
export const runnerClassOf = (file: string, id: string, job: Job): RunnerClass => {
  if (HOSTED_WORKFLOWS.has(file) || job.environment !== undefined || HOSTED_JOBS[file]?.includes(id))
    return 'hosted';
  return HEAVY_JOBS[file]?.includes(id) ? 'heavy' : 'fleet';
};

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

  // 4. Runner routing is centralised: one canonical expression per class, credentials never on the fleet.
  for (const [id, job] of Object.entries(jobs)) {
    const expected = runnerClassOf(wf.file, id, job);
    if (job['runs-on'] !== RUNNER_EXPRESSIONS[expected])
      violations.push(
        `${wf.file}: job "${id}" must use the ${expected} runner (RUNNER_EXPRESSIONS.${expected})`,
      );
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
      // 10. A job holding release or production credentials never restores a dependency cache: any
      //     CI run on main can write it, so a poisoned cache would run next to the credentials.
      if (step.uses === SETUP_ACTION && holdsCredentials(wf.file, job)) {
        const cache = (step.with as Record<string, unknown> | undefined)?.cache;
        if (cache !== 'false')
          violations.push(`${where} restores the pnpm cache in a job with credentials (cache: "false")`);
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
