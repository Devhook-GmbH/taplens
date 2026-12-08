---

name: add-config-variable
description: Use when adding, renaming or removing any configuration value, secret, URL, ID or API key needed by the web app, the extension, release tooling, infra or the backend.
---

# Adding a configuration variable (end-to-end)

1. **Classify:** confidential → GitHub _Secret_; public (ends up in a bundle or is not sensitive)
   → GitHub _Variable_. Web bundle vars are `PUBLIC_*`, extension vars `WXT_*`. Secrets never get
   these prefixes.
2. **Schema:** add the key to the right schema in `packages/shared/src/env/` (`web.ts`,
   `extension.ts`, `release.ts`) with the strictest validator (`secureUrl`, `z.email()`, regex…).
   Add a test case in `packages/shared/src/__tests__/env.test.ts`.
3. **Types (web only):** add it to `apps/web/src/env.d.ts`.
4. **Local:** add a fake placeholder to the app's `.env.example` (never a real value).
5. **CI/CD:** map it in every workflow job that builds/runs the code (`env:` blocks in
   `.github/workflows/ci.yml`, `cd-web.yml`, `release.yml`, …) as `${{ vars.X }}` / `${{ secrets.X }}`.
6. **Infra:** if OpenTofu needs it, add a `variable` with `description`/`validation` and map
   `TF_VAR_x` in `infra.yml`. Mark secrets `sensitive = true`.
7. **Docs:** add a row to `docs/setup-secrets.md` (name, type, where used, example format, how to get it).
8. Use it only through `config/env.ts` (web) or `lib/env.ts` (extension).
9. `pnpm verify`, then commit as `feat(<scope>): …` or `chore(ci): …`.
