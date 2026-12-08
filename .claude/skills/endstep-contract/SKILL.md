---

name: endstep-contract
description: Use when the daily canary fails, when endstep.cc changed its DOM, or when mapping/updating the in-game selectors used by the match detector (packages/shared/src/endstep/contract.ts).
---

# Updating the game-client integration contract

The contract (`packages/shared/src/endstep/contract.ts`) is the only place that knows the third-party
DOM. The extension detector and the canary both read it.

1. **Reproduce:** `pnpm canary` (read-only, live). Read the failing assertion and the Playwright trace
   in `tools/canary/test-results/`.
2. **Inspect** the live page structure (public pages only; for in-game selectors use your own test
   account manually — never automate logins or store credentials in the repo).
3. **Prefer stable hooks:** `data-*`/ARIA attributes > semantic tags > text > classes. Avoid hashed
   CSS-module class names.
4. **Edit** `PUBLIC_CONTRACT` / `GAME_SELECTORS`, bump `CONTRACT_VERSION` (`YYYY.MM.DD`).
5. **Test:** update `apps/extension/src/lib/detection/match-detector.test.ts` with a minimal HTML
   fixture mirroring the new structure, and the E2E fixture `apps/extension/e2e/fixtures/` if needed.
   Run `pnpm verify` and `pnpm --filter @taplens/extension test:e2e`.
6. **Ship** as `fix(shared): update endstep contract to YYYY.MM.DD`, then close the canary issue
   with the commit link. A `fix` triggers a patch release of the extension.
