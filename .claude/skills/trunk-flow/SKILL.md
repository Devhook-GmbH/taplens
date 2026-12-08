---

name: trunk-flow
description: Use when starting, committing or finishing any code change in this repo — the trunk-based branch/commit/verify/PR workflow.
---

# Trunk-based change workflow

1. `git switch main && git pull --rebase` then `git switch -c <type>/<topic>` (types: feat, fix,
   perf, refactor, docs, test, build, ci, chore).
2. Make the smallest change that delivers value; hide unfinished features behind a flag or keep them
   unwired. Plan to merge **within 24h**.
3. Write/adjust tests with the change (see `.claude/rules/testing.md`).
4. `pnpm verify` (+ `pnpm test:e2e` when UI/flows changed). Fix, don't skip.
5. Commit with Conventional Commits; hooks run gitleaks, Biome and commitlint automatically.
6. `git fetch && git rebase origin/main`, push, open a PR using the template. Only `CI passed` must be
   green. Squash-merge; delete the branch.
7. Never `--no-verify`, never force-push `main`, never commit `.env`/build output.
