# ADR-0002 — TypeScript fissato a 6.x

**Stato:** accettata · 2026-12-08

**Contesto.** TypeScript 7 (compilatore nativo) è disponibile, ma parte del tooling (language server
Astro, generazione tipi WXT, Vitest) si appoggia all'API JS del compilatore.

**Decisione.** `typescript@^6` in tutti i workspace. Rivalutare il passaggio a 7 quando `astro check`
e `wxt prepare` lo supportano ufficialmente (Dependabot raggruppa l'aggiornamento in `tooling`).
