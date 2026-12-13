# ADR-0006 — Routing dei runner: flotta self-hosted per la CI, GitHub-hosted per le credenziali

**Stato:** accettata · 2026-12-08 · rivista 2026-12-12

**Decisione (rivista).** Tre espressioni `runs-on` canoniche (`RUNNER_EXPRESSIONS` in
`tools/ci-guard`), assegnate per classe e verificate da `ci-guard`, in linea con le regole della flotta
dell'organizzazione (`Devhook-GmbH/infra-runners`):

- `hosted` (`ubuntu-latest`): tutti i job di `infra.yml`, `cd-backend.yml`, `cd-web.yml`,
  `release.yml` e qualsiasi job con `environment:` — chi detiene credenziali di produzione o di
  infrastruttura gira solo su runner GitHub effimeri. In più due job senza credenziali con gate a
  tempo: `quality-gates` (Lighthouse: punteggi validi solo con `benchmarkIndex` ≥ 1000, la flotta
  misura 369–916) e `perf` (budget p99 di 5 ms: sulla corsia heavy 13,5 ms con mediana raddoppiata e
  stalli fino a 474 ms anche senza altri job nostri; il budget si applica al migliore di 3 round).
- `fleet` (gruppo `github-runners`, label `github-runners`): CI veloce (lint, typecheck, unit test,
  scansioni), `config-audit`, canary.
- `heavy` (stesso gruppo, label `github-runners-heavy`): E2E cross-browser, nella corsia ad
  ammissione controllata.

Le espressioni `fleet`/`heavy` mandano su `ubuntu-latest` le PR da fork, le run di `dependabot[bot]` e
tutto quando `SELF_HOSTED_RUNNERS=false` (kill switch). La variabile `RUNNER_LABEL` è dismessa.

**Conseguenze.** Le credenziali non toccano mai la flotta condivisa; i minuti GitHub-hosted restano
limitati ai deploy (pochi minuti per merge), ai due gate a tempo (Lighthouse e `perf`, pochi minuti
per run di CI) e alle run Dependabot. L'immagine della flotta non include
`gh` né le librerie dei browser: `.github/actions/setup` installa `gh` (versione fissa, SHA-256
verificato) e le dipendenze Playwright (`--with-deps`, sudo senza password) a ogni job; la verifica
pre-checkout dei CD usa `actions/github-script`.

**Storia.** Versione 2026-12-08: un'unica espressione per tutti i job, default
`["self-hosted","linux","x64"]` con override `RUNNER_LABEL`, anche per i job con credenziali.
