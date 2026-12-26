# Trunk-Based Development

- `main` is the trunk and is always deployable: every merge to `main` can reach production
  (landing deploys automatically after CI; the extension ships via release-please).
- **Pull requests only:** `main` accepts changes only through a squash-merged pull request with
  `CI passed` green and the approval of the code owner. `@alscec` is the sole maintainer: the only
  approver and merger (own PRs merge through the maintainer-only ruleset bypass); nobody pushes to
  `main` directly. Contributions other than `@alscec`'s start from an issue `@alscec` labelled
  `approved`; no code or PR before that (`CONTRIBUTING.md`).
- Branches: `<type>/<short-topic>` (e.g. `feat/overlay-drag`), **max 24h** old, one concern each.
  Rebase on `origin/main` before pushing; prefer squash-merge. Unfinished work is hidden behind a
  flag or not wired into the UI yet — never parked on a long-lived branch.
- Commits follow Conventional Commits, validated by commitlint (`commitlint.config.js`):
  `type(scope): subject` with scopes `web|extension|shared|ui|infra|backend|ci|deps|docs|repo|release`.
  `feat` → minor, `fix`/`perf` → patch, `!`/`BREAKING CHANGE:` → major (via release-please).
- Local gates (lefthook, `lefthook.yml`):
  - pre-commit: gitleaks on staged changes, Biome on staged files, `tofu fmt` on infra.
  - commit-msg: commitlint.
  - pre-push: gitleaks on unpushed commits, lint, typecheck, unit tests.
- **Never** bypass hooks (`--no-verify`), force-push `main`, or commit generated output
  (`dist/`, `.output/`, `.wxt/`, `.astro/`). CI re-runs every gate; `CI passed` is the single
  required status check for branch protection.
- If a hook fails, fix the cause. If gitleaks flags a real secret: do not commit it, rotate it, and
  move it to GitHub Secrets.
