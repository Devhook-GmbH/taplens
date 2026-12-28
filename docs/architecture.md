# Architettura

```
                       ┌──────────────────────── Browser dell'utente ────────────────────────┐
 endstep.cc (terzi) ──▶│ content script ─▶ MatchDetector ─▶ view-model ─▶ <Overlay/> (Shadow DOM)│
                       │        │ typed messaging                                              │
                       │        ▼                                                              │
                       │ background SW (composition root) ─▶ Dexie/IndexedDB (storico locale)  │
                       │ popup + dashboard: partite, mazzi, sideboard, impostazioni, bug report │
                       └────────┬───────────────────────────────────────────────────────────────┘
                                │ solo: telemetria anonima (opt-in) · bug report (su richiesta) · account facoltativo: auth + sync
                                ▼
                   Supabase (EU) — Edge Functions (Deno) + Postgres con RLS
 taplens.it ◀── Cloudflare Pages (direct upload da CI) ◀── apps/web (Astro statico)
```

## Pacchetti e regola delle dipendenze

`apps/* → packages/ui → packages/shared`. `packages/shared` è puro (niente DOM, framework o I/O):
gira identico nel browser, in Node (build, tool) e in Deno (Edge Functions).

| Pacchetto         | Responsabilità                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/shared` | schemi Zod (match, mazzi, telemetria, diagnostica), logica di dominio (probabilità ipergeometrica, statistiche, stima archetipo), contratti env, contratto endstep |
| `packages/ui`     | componenti React presentazionali (overlay) e design token Tailwind v4                                                                                              |
| `apps/extension`  | adapter (Dexie, chrome.storage, DOM), composition root, entrypoint WXT                                                                                             |
| `apps/web`        | landing statica SEO/GEO, pagine legali, `llms.txt`, demo con il componente overlay reale                                                                           |
| `tools/*`         | automazioni CI (email di release, canary SRE)                                                                                                                      |

**Dashboard admin** (`apps/web/src/admin`, pagina `/admin`): island React che parla solo con Supabase
Auth e con l'Edge Function `admin-api`; logica e contratti in `packages/shared` (`domain/admin.ts`,
`schemas/admin.ts`). Dettagli e modello di sicurezza: ADR-0007.

**Metriche in sola lettura** (Edge Function `metrics`, ADR-0065): aggregati precalcolati da pg_cron in
`ops_metric_values` ed esposti in formato Prometheus a uno scraper autorizzato (bearer token dedicato,
spenta di default); logica in `packages/shared/src/metrics`. Dettagli: `docs/metrics-endpoint.md`.

## Pattern

- **Ports & adapters** — `MatchRepository`, `ArchetypeEstimator`: le feature future (sync cloud, stima
  basata sulla community) sono nuovi adapter, non riscritture.
- **Observer** — `MatchDetector` emette cambi di stato; con selettori non mappati resta passivo.
- **Presentation model** — l'overlay riceve un `OverlayViewModel` calcolato da funzioni pure.
- **Validazione ai confini** — Zod su env, persistenza, rete, ingest telemetria.
- **Evoluzione degli schemi** — versioni Dexie, chiavi storage `.vN`, `schemaVersion` nella
  telemetria, migrazioni SQL append-only.

## Qualità e sicurezza (sintesi)

| Livello      | Locale (lefthook)                 | CI                                                                                                      |
| ------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Segreti      | gitleaks staged / pre-push        | gitleaks su tutta la storia                                                                             |
| Codice       | Biome sui file staged             | Biome `--error-on-warnings`, Semgrep (SAST)                                                             |
| Tipi e test  | typecheck + unit al pre-push      | typecheck, Vitest con soglie di coverage, Playwright (web desktop/mobile + axe + CSP, estensione reale) |
| Supply chain | pnpm `minimumReleaseAge` 7 giorni, `blockExoticSubdeps`, `trustPolicy: no-downgrade` | `pnpm audit`, dependency review, SBOM CycloneDX, action pinnate a SHA, immagini Docker pinnate a digest, Dependabot con cooldown 7 giorni, policy `tools/ci-guard` (ADR-0010) |
| Infra        | `tofu fmt`                        | `tofu validate`, plan su PR/push, apply manuale legato al digest del plan revisionato (ADR-0012)                                                     |
| Qualità web  | `pnpm quality` · `pnpm lighthouse` | job `quality-gates`: Lighthouse (Perf ≥ 95, A11y/BP/SEO 100), budget bundle, link, header — ADR-0009 |
| Prestazioni  | `pnpm test:perf`                  | job `perf`: 1.000 mutazioni DOM, p99 < 5 ms/evento, nessun long task, nessuno stato/nodo trattenuto     |
| Runner       | —                                 | CI sulla flotta self-hosted (E2E nella corsia heavy), job con credenziali, gate a tempo (Lighthouse, `perf`), PR da fork e Dependabot su GitHub-hosted — `docs/self-hosted-runners.md` |

Decisioni rilevanti: vedi `docs/adr/`.
