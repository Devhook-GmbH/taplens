---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/e2e/**"
  - "tools/canary/**"
---
# Testing

- **Pyramid:** pure logic in `packages/shared` → Vitest unit tests (coverage thresholds enforced:
  90% lines on shared). Adapters (Dexie, logger, detector) → Vitest with `fake-indexeddb`/happy-dom.
  Components → Testing Library by role/label (what users perceive), never by class names.
- **E2E (Playwright):** landing/legal/admin run on Chromium, Firefox and WebKit × desktop 1440×900 /
  mobile 375×812: axe with zero violations in all 5 languages, keyboard and touch-target usability,
  "no console errors" (catches CSP violations and hydration errors). Firefox extension compatibility is
  gated by `web-ext lint` (Playwright cannot load extensions there). The extension E2E loads the real build in Chromium
  and serves a **local fixture** for the game client origin — tests never hit endstep.cc.
- The only test that touches the live site is the canary (`tools/canary`), read-only, once a day.
- Bug fix ⇒ regression test first. New user flow ⇒ E2E. New schema ⇒ tests for accepted and
  rejected shapes (especially privacy contracts).
- **Coverage floor** (`vitest.coverage.ts`): lines 85 · branches 80 · functions 85 · statements 85,
  enabled in every Vitest config (blocking on plain `pnpm test`). Packages may raise it, never lower it.
- **Unhappy paths are mandatory**, not optional extras: corrupted/legacy data (validate on read, skip and
  report), storage quota (`StorageFullError`, logging never throws), unmapped or invalid selectors
  (`unmapped` / `contract-broken`, detector goes passive), telemetry without opt-in (no network call,
  fail closed if the preference is unreadable), network errors/timeouts/HTTP errors (typed results, never
  thrown into gameplay), UI fallbacks (error boundary, explicit error + retry states, no endless spinners,
  landing usable without JS or with failed assets).
- Tests must be deterministic: no real time/network/randomness without injection or fixtures.
