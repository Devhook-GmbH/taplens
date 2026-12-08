# ADR-0001 — Monorepo pnpm + Turborepo + Biome

**Stato:** accettata · 2026-12-08

**Contesto.** Estensione, landing, backend e tooling condividono schemi e logica; serve una sola
fonte di verità e pipeline veloci.

**Decisione.** Monorepo pnpm workspaces (`apps/*`, `packages/*`, `tools/*`) orchestrato da Turborepo
(cache dei task). Pacchetti interni consumati come sorgente TS (nessuna build intermedia). Biome come
unico linter/formatter (un binario, veloce, regole a11y incluse). pnpm `minimumReleaseAge` a 3 giorni.

**Conseguenze.** Un `pnpm verify` copre tutto; i pacchetti interni non sono pubblicabili su npm così
come sono (non serve).
