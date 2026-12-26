---
name: verify-change
description: Use before claiming a change is done or opening a PR — which checks, E2E suites and bundle/quality gates to run for the paths you changed, and how to report the result.
---

# Verify a change by the paths it touches

`git diff --name-only origin/main...HEAD` lists the paths. Run every row that matches, one heavy job
at a time (E2E, Lighthouse and builds are memory-hungry; locally prefer one Chromium project with
`--workers=1` and leave the full browser matrix to CI).

| Paths                                              | Run                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------ |
| any                                                | `pnpm verify` (lint, typecheck, unit tests + coverage floors, build)                 |
| `apps/web/**`                                      | `pnpm --filter @taplens/web build`, `pnpm --filter @taplens/web test:e2e`, `pnpm quality` |
| `apps/extension/**`, `packages/ui/**`              | `pnpm --filter @taplens/extension build` (Chrome + Firefox), `pnpm --filter @taplens/extension test:e2e`, `pnpm quality` |
| match tracking (`apps/extension/src/lib/detection/**`) | `pnpm test:perf`                                                 |
| `packages/shared/**`                               | both rows above if the apps import what changed                                      |
| `packages/shared/src/env/**`, `.github/**`, `.env.example` | `pnpm config:check`, `pnpm --filter @taplens/ci-guard test`                  |
| `supabase/functions/**`                            | `deno check` / `deno test` as in `.github/workflows/ci.yml` › backend                |
| `infra/**`                                         | `tofu fmt -check -recursive infra` and `tofu validate`                               |

Notes:

- `pnpm quality` checks **bundle budgets** (`tools/quality/src/budgets.ts`) on the build output that
  is on disk: rebuild both extension targets (`rm -rf apps/extension/.output` first) and the web app
  before running it, or it measures stale files. It also needs `PUBLIC_SITE_URL` in the environment
  (the `.env.example` placeholder works).
- Over budget? Trim first (reuse strings, helpers, existing Tailwind classes; no new dependency).
  Never raise a budget yourself: report the measured sizes in the PR for `@alscec` to decide.
- The extension E2E loads the last build in `apps/extension/.output/chrome-mv3`; it does not rebuild.
- New strings: all five dictionaries of the surface (the build fails on a missing key).
- Report in the PR exactly what ran and its result. A failure you could not fix is reported with its
  output, never hidden, skipped or "fixed" by weakening a test, threshold or rule.
