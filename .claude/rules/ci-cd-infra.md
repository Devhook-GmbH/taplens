---
paths:
  - ".github/**"
  - "infra/**"
  - "supabase/**"
---
# CI/CD, infrastructure & backend

- **Actions hardening:** pin every third-party action to a full commit SHA with a `# vX.Y.Z` comment
  (Dependabot updates them); top-level `permissions: contents: read`, widen per job only;
  `persist-credentials: false` on checkout; never interpolate untrusted `${{ }}` (PR titles, branch
  names, release notes) inside `run:` — pass via `env:`.
- **Fail-fast config gate:** the FIRST step of every job that consumes `vars.*`/`secrets.*` (before
  checkout/setup) is `Fail-fast — required configuration`, an inline copy of
  `.github/scripts/require-config.sh` listing every required key (names only, never values). CI uses
  a `preflight` job that config-consuming jobs `need`. `tools/ci-guard` tests enforce: valid YAML (no
  duplicate keys), gate present and identical to the canonical script, every referenced key covered
  by a gate and documented in `docs/setup-secrets.md`, actions pinned to SHAs, top-level permissions.
  Truly optional keys go in `OPTIONAL_KEYS` (`tools/ci-guard/src/policy.ts`) — justify in the PR.
- **Keyless where possible:** prefer OIDC over long-lived keys for any new cloud integration. Exception:
  Chrome Web Store publishing uses the owner's OAuth2 refresh token (`CWS_*` secrets, ADR-0011) because
  an individual publisher cannot authorize a service account; `tools/release` `submit-chrome` exchanges it
  per run for a short-lived access token passed only in `wxt-publish-extension`'s process env (never
  printed, so no `::add-mask::`). Never `wxt submit`: it loads the build config and exits 1 silently
  without the `WXT_*` build env. Publish jobs ship the package built from the tag with tooling from the
  run's commit, so a failed publish is fixed on `main` and re-shipped via `workflow_dispatch` `tag=`.
- **Deploy gates:** CD workflows run on `workflow_run` of a successful CI on `main` and ship only
  the tip of `main`: a `target` job outside the deploy queue skips a commit that `main` has moved past
  (CI runs finish out of order), and `concurrency` sits on the deploy job (ADR-0043); production jobs
  use GitHub Environments (`production`, `chrome-web-store`, `infrastructure`) restricted to `main`
  (required reviewers need GitHub Enterprise for private repos; the human gates live in the process).
- **OpenTofu:** declarative only — no click-ops. Encrypted state (client-side AES-GCM) in R2;
  `tofu fmt`, `validate` in CI, plan on PR/push/dispatch; apply only via `workflow_dispatch` on `main`
  with `apply=true` and the reviewed `plan_digest` (ADR-0012, enforced by ci-guard). Commit `.terraform.lock.hcl`
  (multi-platform). Never commit `*.tfvars`, `backend.hcl`, state or plans.
- **Supabase:** schema changes only as new files in `supabase/migrations/` (never edit an applied
  one); RLS enabled on every table; service-role key only inside Edge Functions (auto-injected).
  Edge Functions import shared Zod schemas from `packages/shared`. Relative imports there carry the
  `.ts` extension (Biome `useImportExtensions`; `deno check` runs without `sloppy-imports`): the
  CLI's server-side bundler (`functions deploy --use-api`) uploads only what it can resolve
  explicitly, and bare specifiers resolve through `supabase/functions/deno.json` (`import_map` in
  `config.toml`).
- Any new secret/variable ⇒ update `docs/setup-secrets.md` in the same PR.
