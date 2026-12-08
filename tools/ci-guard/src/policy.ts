import { parse } from 'yaml';

export const GATE_STEP_NAME = 'Fail-fast — required configuration';

/** Keys that may legitimately be empty (feature flags, optional legal fields, dry-run switches). */
export const OPTIONAL_KEYS: ReadonlySet<string> = new Set([
  'PUBLIC_COMPANY_REA',
  'PUBLIC_COMPANY_SHARE_CAPITAL',
  'CHROME_PUBLISH_TYPE',
  'RELEASE_EMAIL_DRY_RUN',
  'ENABLE_SUPABASE',
  'ENABLE_BACKEND_DEPLOY',
  'EMAIL_DNS_RECORDS_JSON',
]);

type Dict = Record<string, unknown>;
export interface Step extends Dict {
  name?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
}
export interface Job extends Dict {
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
    for (const key of gateKeys(gate)) {
      const expr = gate.env?.[key] ?? wf.doc.env?.[key];
      const ok =
        typeof expr === 'string' && new RegExp(`^\\$\\{\\{\\s*(vars|secrets)\\.${key}\\s*\\}\\}$`).test(expr);
      if (!ok)
        violations.push(`${wf.file}: gate in "${id}" does not map ${key} to vars.${key}/secrets.${key}`);
    }
  }

  // 4. Supply chain: third-party actions pinned to a full commit SHA.
  for (const [id, job] of Object.entries(jobs)) {
    for (const step of job.steps ?? []) {
      const uses = step.uses;
      if (uses && !uses.startsWith('./') && !uses.startsWith('docker://') && !/@[0-9a-f]{40}$/.test(uses)) {
        violations.push(`${wf.file}: job "${id}" uses unpinned action ${uses}`);
      }
    }
  }
  return violations;
};
