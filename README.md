# TapLens

Tracker automatico delle partite di Magic: The Gathering per il browser — estensione Manifest V3
(Chrome · Edge · Brave) compatibile con il client web endstep.cc, landing page `taplens.it` e backend
minimale. Un prodotto **Devhook S.r.l.**

> TapLens è un progetto indipendente, non affiliato né approvato da Endstep o Wizards of the Coast.

## Avvio rapido

```sh
corepack enable            # usa la versione di pnpm fissata in package.json
pnpm install               # installa dipendenze e git hooks (lefthook)
cp apps/web/.env.example apps/web/.env
cp apps/extension/.env.example apps/extension/.env
pnpm dev:web               # http://localhost:4321
pnpm dev:extension         # build di sviluppo dell'estensione con HMR
pnpm verify                # lint + typecheck + test + build (da lanciare prima di ogni push)
pnpm test:e2e              # Playwright (serve: pnpm --filter @taplens/web exec playwright install chromium)
```

Prerequisiti: Node ≥ 22.12, pnpm 10, [gitleaks](https://github.com/gitleaks/gitleaks#installing)
(obbligatorio: gli hook bloccano commit e push senza secret scanning), opzionale OpenTofu ≥ 1.10.

## Struttura

| Percorso                        | Contenuto                                                                                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/extension`                | Estensione WXT + React + Tailwind v4 + Dexie (overlay in-game, popup, background)                                                                                     |
| `apps/web`                      | Landing Astro statica (IT/EN), pagine legali, SEO (JSON-LD, sitemap) e GEO (`/llms.txt`)                                                                              |
| `packages/shared`               | Schemi Zod, logica di dominio, contratti di configurazione, contratto endstep                                                                                         |
| `packages/ui`                   | Overlay React condiviso e design token                                                                                                                                |
| `tools/release`, `tools/canary` | Email di changelog (Resend) e canary SRE giornaliero                                                                                                                  |
| `supabase/`                     | Migrazioni Postgres (RLS) ed Edge Functions                                                                                                                           |
| `infra/`                        | OpenTofu: Cloudflare Pages, DNS, hardening zona, progetto Supabase                                                                                                    |
| `docs/`                         | [Secrets e Variables](docs/setup-secrets.md), [architettura](docs/architecture.md), [ADR](docs/adr), [privacy](docs/privacy-by-design.md), [roadmap](docs/roadmap.md) |

Regole di sviluppo (Trunk-Based Development, zero hardcoding, privacy, UI/UX): [CLAUDE.md](CLAUDE.md) e
[.claude/rules](.claude/rules).
