<!--
Pull requests are reviewed only when they implement an issue the maintainer labelled `approved`
(CONTRIBUTING.md). Without one, the pull request is closed: open an issue first.
@alscec is the sole maintainer: only @alscec approves and merges, after CI passed is green.
-->

## Issue

Closes #<!-- number of the approved issue -->

## What & why

<!-- One or two sentences: what changes for the player or the codebase, and why. -->

## How it was verified

<!-- Commands you ran and their result (pnpm verify, E2E, pnpm quality …). Say honestly if something failed or was not run. -->

## Checklist

- [ ] The linked issue is labelled `approved` by @alscec (sole maintainer and approver) and this pull request stays within its scope
- [ ] Branch from up-to-date `main`; Conventional Commit title (`feat(extension): …`, `fix(web): …`)
- [ ] `pnpm verify` passes; relevant E2E and `pnpm quality` (bundle budgets) pass, or failures are explained above
- [ ] Tests added/updated (regression test for a bug, E2E for a new user flow, unhappy paths)
- [ ] No secrets, `.env` files, production URLs, IDs or build output committed
- [ ] Privacy: no new data leaves the device, or a privacy review is requested here (`.claude/rules/privacy-gdpr-legal.md`)
- [ ] UI: keyboard-accessible, reduced-motion safe, overlay still collapses to an icon; new strings in all five languages
- [ ] New dependency? Justified above (or none added)

## AI assistance

<!-- Did an AI coding agent help? Which one? You remain the author and must be able to explain every line. -->
