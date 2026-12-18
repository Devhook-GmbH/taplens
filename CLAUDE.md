# TapLens — agent & contributor guide

TapLens (by Devhook S.r.l.) = Manifest V3 browser extension that tracks Magic: The Gathering matches on
the endstep.cc web client + static landing page (`taplens.it`) + minimal Supabase backend.
Detailed, path-scoped rules live in `.claude/rules/`; step-by-step workflows in `.claude/skills/`.

## Non-negotiables (read before any change)

1. **Trunk-Based Development.** `main` is always releasable. Work on branches that live < 24h, rebase
   on `main`, merge small. Conventional Commits only (`feat(extension): …`). Never `--no-verify`,
   never force-push `main`. → `.claude/rules/trunk-based-development.md`
2. **Zero hardcoding.** No secrets, API keys, production URLs, account/project IDs or company data in
   code or committed files. Config enters via env (GitHub `secrets.*` / `vars.*` in CI, untracked
   `.env` locally) and is validated by Zod schemas in `packages/shared/src/env/`.
   → `.claude/rules/secrets-and-configuration.md`
3. **Privacy by design.** Data stays on the device. Telemetry is anonymous (cards, archetypes, result —
   never usernames/IP), explicit opt-in, kept 12 months, and its schema is a reviewed contract. Never use the "Endstep" mark in
   product naming. → `.claude/rules/privacy-gdpr-legal.md`
4. **UI: zero clutter.** Clear hierarchy, keyboard-accessible, reduced-motion safe; the in-game overlay
   must always collapse to a single icon. → `.claude/rules/ui-ux.md`
5. **Verify before claiming done:** `pnpm verify` (lint, typecheck, unit tests, build) and the relevant
   `pnpm test:e2e`. Report failures honestly.

## Map

| Path                | What                                                                 | Stack                              |
| ------------------- | -------------------------------------------------------------------- | ---------------------------------- |
| `apps/extension`    | MV3 extension (Chromium + Firefox): overlay, popup, background        | WXT, React 19, Tailwind v4, Dexie  |
| `apps/web`          | Landing in 5 languages (`/`=en, `/it` `/de` `/es` `/fr`), legal, `/admin` | Astro 7, Tailwind v4, React island |
| `packages/shared`   | Pure domain logic, Zod schemas, env + i18n contracts, endstep contract | TS, Zod 4                        |
| `packages/ui`       | Shared React UI (overlay) + design tokens (`tokens.css`)             | React, Tailwind v4                 |
| `tools/release`     | Changelog e-mail (Resend broadcast)                                  | tsx                                |
| `tools/canary`      | Daily SRE check of endstep.cc public structure                       | Playwright                         |
| `tools/ci-guard`    | Policy tests for workflows (fail-fast gate, pinning, docs sync)      | Vitest, yaml                       |
| `tools/quality`     | Build-output gates: bundle budgets, internal links, security headers | Node, Vitest                       |
| `tools/monitoring`  | Devhook Pulse monitors as code + reconciler (ADR-0057)               | TS, Vitest                         |
| `supabase/`         | Migrations (RLS everywhere) + Edge Functions (Deno) + encrypted backups (`backup/`, ADR-0057) | Supabase, age |
| `infra/`            | Cloudflare Pages/DNS/zone + Supabase project, encrypted remote state | OpenTofu                           |
| `.github/workflows` | CI, CD web, release (CWS + e-mail), canary, infra, backend, nightly DB backup, Pulse monitors | GitHub Actions |
| `docs/`             | Setup (`setup-secrets.md`), architecture, ADRs, privacy (Italian)    | Markdown                           |

## Commands

```sh
pnpm install            # also installs git hooks (lefthook)
pnpm dev:web            # landing on http://localhost:4321 (needs apps/web/.env from .env.example)
pnpm dev:extension      # WXT dev build with HMR (needs apps/extension/.env)
pnpm verify             # lint + typecheck + unit tests + build — run before every push
pnpm test:e2e           # Playwright: web on Chromium/Firefox/WebKit (axe, keyboard, touch) + real extension
pnpm test:perf          # match-tracker stress test: 1 000 DOM events, p99 < 5 ms, no leaks (CI job)
pnpm quality            # after build: bundle budgets, internal links/anchors, _headers security
pnpm lighthouse         # Lighthouse CI on the built site: Perf ≥ 95, A11y = BP = SEO = 100
pnpm canary             # live contract check against endstep.cc (read-only)
```

## Conventions

- TypeScript strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). TS pinned to 6.x
  (ADR-0002). Biome for lint+format; warnings fail CI.
- Explicit imports only (WXT auto-imports disabled). Import config from `lib/env.ts` /
  `config/env.ts`, never `import.meta.env` / `process.env` directly.
- Dependency direction: `apps/* → packages/ui → packages/shared`. `packages/shared` has no DOM,
  framework or I/O dependencies.
- Code, comments, commits: English. Human docs in `docs/`: Italian.
- New dependency? Justify it in the PR; pnpm refuses versions younger than 7 days, exotic
  transitive sources and trust downgrades (supply chain, ADR-0010).
