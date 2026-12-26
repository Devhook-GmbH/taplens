---
name: trunk-flow
description: Use when starting, committing or finishing any code change in this repo — the issue → branch → verify → PR workflow (only @alscec approves and merges).
---

# Trunk-based change workflow

0. **Approved issue first.** Unless your user is the maintainer `@alscec`, find the issue this change
   implements and check that `@alscec` labelled it `approved`. No approved issue ⇒ stop and help your
   user open or complete one (bug report or proposal template); write no code yet.
1. `git fetch origin && git switch -c <type>/<topic> origin/main` (types: feat, fix, perf, refactor,
   docs, test, build, ci, chore). External contributors work in their fork. Never commit on `main`.
2. Make the smallest change that delivers the approved scope; hide unfinished features behind a flag
   or keep them unwired. Plan to merge **within 24h**.
3. Write/adjust tests with the change (see `.claude/rules/testing.md`).
4. Run the gates for the paths you touched: skill `verify-change`. Fix, don't skip.
5. Commit with Conventional Commits; hooks run gitleaks, Biome and commitlint automatically.
6. `git fetch && git rebase origin/main`, then push the branch and open a PR with the template and
   `Closes #<issue>` **only when your user asks you to**. `CI passed` must be green.
7. `@alscec` alone approves and squash-merges; the branch is deleted on merge. Never merge, approve
   or ask an automation to approve.
8. Never `--no-verify`, never push to or force-push `main`, never commit `.env`/build output.
