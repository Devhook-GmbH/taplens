# Secrets & configuration (zero hardcoding)

## Rules

- Never write in code or committed files: secrets, tokens, API keys, passwords, production URLs,
  domains of our own services, account/zone/project/extension/segment IDs, company legal data.
- Never commit `.env` files. Only `.env.example` with obviously fake placeholders is tracked.
- Sources of truth:
  - CI/CD: GitHub **Secrets** (`secrets.*`) for confidential values, GitHub **Variables** (`vars.*`)
    for public configuration. Full list: `docs/setup-secrets.md` — keep it in sync.
  - Local: untracked `apps/*/.env` copied from `.env.example`.
  - Supabase Edge Functions: `supabase secrets set` from the backend workflow.
  - OpenTofu: `TF_VAR_*` from the workflow; backend config via `-backend-config`.
- Every value is validated by a Zod schema in `packages/shared/src/env/` (`parseEnv`), at build
  start (`astro.config.ts`, `wxt.config.ts` hook) and at runtime (`config/env.ts`, `lib/env.ts`).
  Error messages list variable **names only** — never values. Keep it that way.
- Values compiled into the web bundle or the extension zip (`PUBLIC_*`, `WXT_*`) are public by
  design. A secret must never get one of these prefixes.

## Allowed constants (not configuration)

- The third-party integration contract (`packages/shared/src/endstep/contract.ts`): public origin
  and selectors of the game client, versioned and verified by the canary.
- Product copy and prices displayed on the landing page (`apps/web/src/i18n/*`).

## Adding a variable

Use `.claude/skills/add-config-variable/SKILL.md` (schema → `.env.example` → workflow env → docs).
