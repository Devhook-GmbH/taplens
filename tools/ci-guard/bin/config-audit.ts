/**
 * Configuration smoke test: are all GitHub Secrets/Variables the workflows need configured?
 *
 *   pnpm config:check                                  # every workflow
 *   pnpm config:check -- --workflow cd-web.yml         # only what a deploy is about to use
 *   pnpm config:check -- --repo owner/name             # explicit repository (default: GH_REPO,
 *                                                      # GITHUB_REPOSITORY, then the current checkout)
 *
 * Requires the `gh` CLI, authenticated (locally `gh auth login`; in CI `GH_TOKEN`). Exit code 1 if any
 * active job lacks a key, 2 on usage/access errors. Prints key NAMES only — values never reach this
 * process (variables are reduced to booleans by `gh --jq`, secret values are never readable).
 */
import { execFile } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import {
  audit,
  fetchInventory,
  formatReport,
  type GhRunner,
  ghFailureReason,
  requirementsOf,
  selectWorkflows,
} from '../src/config-audit.ts';
import { parseWorkflow } from '../src/policy.ts';

const run = promisify(execFile);
const gh: GhRunner = async (args) => {
  try {
    return (await run('gh', [...args], { maxBuffer: 8 * 1024 * 1024 })).stdout;
  } catch (error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    if ((error as { code?: unknown }).code === 'ENOENT') throw new Error('gh CLI not found on PATH');
    throw new Error(`gh ${args.slice(0, 3).join(' ')}: ${ghFailureReason(stderr)}`);
  }
};

const out = (line: string) => process.stdout.write(`${line}\n`);
const inActions = process.env.GITHUB_ACTIONS === 'true';
const warn = (message: string) => console.warn(inActions ? `::warning::${message}` : `! ${message}`);

const main = async (): Promise<number> => {
  const argv = process.argv.slice(2);
  const { values } = parseArgs({
    // `pnpm config:check -- --workflow x` forwards a literal `--`: accept both spellings.
    args: argv[0] === '--' ? argv.slice(1) : argv,
    options: { repo: { type: 'string' }, workflow: { type: 'string', multiple: true } },
    allowPositionals: false,
  });
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const dir = path.join(root, '.github/workflows');
  const all = readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => parseWorkflow(f, readFileSync(path.join(dir, f), 'utf8')));
  const requirements = requirementsOf(selectWorkflows(all, values.workflow ?? []));

  const repo =
    values.repo ??
    process.env.GH_REPO ??
    process.env.GITHUB_REPOSITORY ??
    (await gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])).trim();

  const reports = audit(requirements, await fetchInventory(gh, repo, warn));
  for (const line of formatReport(reports, inActions)) out(line);

  const failed = reports.filter((r) => r.status === 'fail');
  const missing = failed.reduce((n, r) => n + r.findings.length, 0);
  if (inActions && process.env.GITHUB_STEP_SUMMARY) {
    const rows = reports.map(
      (r) =>
        `| ${r.workflow} | ${r.job} | ${r.environment ?? '—'} | ${
          r.status === 'ok'
            ? '✅'
            : r.status === 'dormant'
              ? '⏸ disabled'
              : `❌ ${r.findings.map((f) => f.name).join(', ')}`
        } |`,
    );
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        '### Configuration audit',
        '',
        '| Workflow | Job | Environment | Status |',
        '|---|---|---|---|',
        ...rows,
        '',
      ].join('\n'),
    );
  }
  if (failed.length > 0) {
    console.error(
      `\n${missing} configuration problem(s) in ${failed.length} job(s) — see docs/setup-secrets.md`,
    );
    return 1;
  }
  out('\nAll required GitHub Secrets/Variables are configured.');
  return 0;
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(`config-audit: ${error instanceof Error ? error.message : 'failed'}`);
    process.exit(2);
  },
);
