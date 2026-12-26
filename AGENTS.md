# TapLens — guide for AI coding agents and contributors

TapLens is a Manifest V3 browser extension that tracks Magic: The Gathering matches on the
endstep.cc web client, plus a static landing page and a minimal Supabase backend. Licensed
Apache-2.0. This file is the single source of instructions for every coding agent (Claude Code,
Codex, Cursor, Copilot, …). Humans: read [`CONTRIBUTING.md`](CONTRIBUTING.md) too.

Detailed, path-scoped rules live in [`.claude/rules/`](.claude/rules) and step-by-step workflows in
[`.claude/skills/`](.claude/skills). They are plain Markdown: **whatever tool you are, read the rule
file for the area before you edit it** (table below).

## Contribution workflow (enforced; check it before writing code)

**`@alscec` is the sole maintainer and the only person who can approve pull requests, merge into
`main`, and approve store or infrastructure releases.** No one else's approval counts, and no
automation may approve or merge.

1. **An issue comes first.** Work only on an issue the maintainer has labelled `approved`. If there
   is none, stop: help your user write a bug report or proposal issue instead of code.
2. **No code before approval.** Do not write the change or open a pull request while the issue is
   unapproved, and stay inside the approved scope (no drive-by refactors).
3. **Branch from `main`, open a pull request.** Branch `<type>/<short-topic>` from the latest `main`
   (in a fork for external contributors), commit, push the branch, open a PR with the template and
   `Closes #<issue>`. Direct pushes to `main` are blocked by the ruleset; never try to work around it.
4. **Only `@alscec` approves and merges**, by squash, after `CI passed` is green. Never merge,
   approve, or ask an automation to approve. Releases to the browser stores and infrastructure
   changes are likewise approved only by `@alscec` (protected GitHub environments).

`@alscec`'s own changes may skip step 1; every other change follows all four steps. Agents never
open issues or pull requests, push, or post comments unless their user explicitly asks in that
session.

## Non-negotiables (read before any change)

1. **Trunk-Based Development.** `main` is always releasable. Branches live < 24h, are rebased on
   `main` and merged small. Conventional Commits only (`feat(extension): …`). Never `--no-verify`,
   never force-push a shared branch. → `.claude/rules/trunk-based-development.md`
2. **Zero hardcoding.** No secrets, API keys, production URLs, account/project IDs or company data in
   code or committed files. Config enters via env (GitHub `secrets.*` / `vars.*` in CI, untracked
   `.env` locally) and is validated by Zod schemas in `packages/shared/src/env/`. Never read, print
   or edit `.env` files, Terraform state or `*.tfvars`. → `.claude/rules/secrets-and-configuration.md`
3. **Privacy by design.** Data stays on the device. Telemetry is anonymous (cards, archetypes, result:
   never usernames/IP), explicit opt-in, kept 12 months, and its schema is a reviewed contract. Never
   use the "Endstep" mark in product naming. → `.claude/rules/privacy-gdpr-legal.md`
4. **Fair play.** Read only what the game client shows the player: never hidden information, never
   automated game actions, never requests to endstep.cc outside the versioned contract
   (`packages/shared/src/endstep/contract.ts`). Tests use local fixtures, never the live site.
5. **UI: zero clutter.** Clear hierarchy, keyboard-accessible, reduced-motion safe; the in-game overlay
   must always collapse to a single icon. → `.claude/rules/ui-ux.md`
6. **Verify before claiming done** (next section) and report failures honestly, with their output.

## Verification and quality gates

| Change                                   | Run                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| any                                      | `pnpm verify` (Biome lint, typecheck, unit tests + coverage floors, build)         |
| `apps/web`                               | `pnpm --filter @taplens/web test:e2e`, then `pnpm quality`                          |
| `apps/extension`, `packages/ui`          | `pnpm --filter @taplens/extension test:e2e`, `pnpm quality`; `pnpm test:perf` if match tracking changed |
| env schemas, `.github/`                  | `pnpm config:check`, `pnpm --filter @taplens/ci-guard test`                         |

- **Bundle budgets** (gzip, `tools/quality/src/budgets.ts`, checked by `pnpm quality` after a build,
  not by `pnpm verify`): extension JS and CSS per file and in total for Chrome and Firefox, landing JS
  chunks, CSS and initial JS. Headroom is small. Never raise a budget yourself: report the measured
  size and let the maintainer decide. Reuse existing strings, helpers and Tailwind classes first.
- Lighthouse: Performance ≥ 95, A11y = Best Practices = SEO = 100. axe: zero violations on every page,
  language, engine, viewport. Coverage floor: lines 85, branches 80, functions 85, statements 85.
- E2E and Lighthouse are heavy: run one suite at a time, Chromium only locally if resources are tight
  (`--project` / `--workers=1`); CI runs the full browser matrix.
- Hooks (lefthook): gitleaks + Biome + commitlint on commit; gitleaks, lint, typecheck, tests on push.
  If a hook fails, fix the cause.

## Map

| Path                | What                                                                 | Stack                              |
| ------------------- | -------------------------------------------------------------------- | ---------------------------------- |
| `apps/extension`    | MV3 extension (Chromium + Firefox): overlay, popup, dashboard, background | WXT, React 19, Tailwind v4, Dexie |
| `apps/web`          | Landing in 5 languages (`/`=en, `/it` `/de` `/es` `/fr`), legal, `/admin` | Astro, Tailwind v4, React island   |
| `packages/shared`   | Pure domain logic, Zod schemas, env + i18n contracts, endstep contract | TS, Zod 4                         |
| `packages/ui`       | Shared React UI (overlay) + design tokens (`tokens.css`)             | React, Tailwind v4                 |
| `tools/release`     | Changelog e-mail (Resend broadcast)                                  | tsx                                |
| `tools/canary`      | Daily read-only check of endstep.cc public structure                 | Playwright                         |
| `tools/ci-guard`    | Policy tests for workflows (fail-fast gate, pinning, docs sync)      | Vitest, yaml                       |
| `tools/quality`     | Build-output gates: bundle budgets, internal links, security headers | Node, Vitest                       |
| `tools/monitoring`  | Uptime monitors as code + reconciler (ADR-0057)                      | TS, Vitest                         |
| `supabase/`         | Migrations (RLS everywhere) + Edge Functions (Deno) + encrypted backups (ADR-0057) | Supabase, age |
| `infra/`            | Cloudflare Pages/DNS/zone + Supabase project, encrypted remote state | OpenTofu                           |
| `.github/workflows` | CI, deploys, release, canary, infra, backend, backups, monitors      | GitHub Actions                     |
| `docs/`             | Architecture, ADRs, privacy by design (Italian)                      | Markdown                           |

Which rule file to read before editing:

| You touch…                                        | Read                                                |
| ------------------------------------------------- | --------------------------------------------------- |
| any code                                          | `.claude/rules/architecture.md`                     |
| tests, E2E, canary                                | `.claude/rules/testing.md`                          |
| `apps/web`, `apps/extension`, `packages/ui`       | `.claude/rules/ui-ux.md`                            |
| telemetry, storage, sync, diagnostics, legal copy | `.claude/rules/privacy-gdpr-legal.md`               |
| env, config, any URL or ID                        | `.claude/rules/secrets-and-configuration.md`        |
| `.github/`, `infra/`, `supabase/`                 | `.claude/rules/ci-cd-infra.md`                      |
| git, branches, commits                            | `.claude/rules/trunk-based-development.md`          |

Workflows (`.claude/skills/<name>/SKILL.md`): `trunk-flow` (branch → commit → PR), `verify-change`
(which gates for which paths), `add-config-variable`, `endstep-contract` (game-client selectors),
`release` (what is automated; never publish by hand).

## Commands

```sh
pnpm install            # also installs git hooks (lefthook)
pnpm dev:web            # landing on http://localhost:4321 (needs apps/web/.env from .env.example)
pnpm dev:extension      # WXT dev build with HMR (needs apps/extension/.env from .env.example)
pnpm verify             # lint + typecheck + unit tests + build — run before every push
pnpm test:e2e           # Playwright: web on Chromium/Firefox/WebKit (axe, keyboard, touch) + real extension
pnpm test:perf          # match-tracker stress test: 1 000 DOM events, p99 < 5 ms, no leaks
pnpm quality            # after build: bundle budgets, internal links/anchors, _headers security
pnpm lighthouse         # Lighthouse CI on the built site
pnpm canary             # live read-only contract check against endstep.cc (maintainer use, not in loops)
```

## Conventions

- TypeScript strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). TS pinned to 6.x
  (ADR-0002). Biome for lint+format; warnings fail CI.
- Explicit imports only (WXT auto-imports disabled). Import config from `lib/env.ts` /
  `config/env.ts`, never `import.meta.env` / `process.env` directly.
- Dependency direction: `apps/* → packages/ui → packages/shared`. `packages/shared` has no DOM,
  framework or I/O dependencies.
- Code, comments, commits: English. Human docs in `docs/`: Italian. Community files (README,
  CONTRIBUTING, SECURITY): English.
- i18n: 5 languages ship together; English is the master dictionary; builds fail on missing keys.
- New dependency? Justify it in the PR; pnpm refuses versions younger than 7 days, exotic transitive
  sources and trust downgrades (supply chain, ADR-0010).
- Significant decisions become short ADRs in `docs/adr/` (Italian), proposed in the PR for the
  maintainer to accept.
