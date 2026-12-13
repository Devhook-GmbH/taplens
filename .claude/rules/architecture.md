# Architecture & design patterns

- **Layers / dependency rule:** `apps/*` (composition, adapters, UI) → `packages/ui` (presentational
  React) → `packages/shared` (pure domain + schemas). Inner layers never import outer ones.
  `packages/shared` must stay framework-, DOM- and I/O-free so it runs in browser, Node and Deno.
- **Ports & adapters:** depend on interfaces (`MatchRepository`, `ArchetypeEstimator`), implement
  adapters at the edge (`DexieMatchRepository`, `SignatureArchetypeEstimator`). Future features (cloud
  sync, community estimator) are new adapters, not rewrites.
- **Composition root:** the extension background (`entrypoints/background.ts`) wires adapters to
  typed messages (`lib/messaging.ts`, `@webext-core/messaging`). Content scripts never touch
  IndexedDB directly.
- **Presentation model:** UI renders view-models (`OverlayViewModel`) produced by pure mappers
  (`lib/overlay/view-model.ts`); components hold no domain logic.
- **Observer:** `MatchDetector` emits state changes; it never guesses — unmapped selectors ⇒ passive.
- **Validation at boundaries:** Zod at every trust boundary (env, persistence, messages from the
  network, telemetry ingest). Schemas are the single source of truth for types (`z.infer`).
- **Schema evolution:** Dexie → add `.version(n+1)` with upgrade; storage keys carry `.vN`;
  telemetry has `schemaVersion`; SQL changes only via new migration files.
- Prefer small pure functions + tests over classes; use classes for stateful adapters.
- Record significant decisions as ADRs in `docs/adr/` (Italian, short).
