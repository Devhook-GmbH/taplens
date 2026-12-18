# Runner GitHub Actions: flotta self-hosted e GitHub-hosted

Ogni job usa una delle tre espressioni `runs-on` canoniche (`RUNNER_EXPRESSIONS` in
`tools/ci-guard/src/policy.ts`); `ci-guard` verifica che ogni job usi quella della sua classe (ADR-0006,
allineato alle regole della flotta in `Devhook-GmbH/infra-runners`).

| Classe   | Job                                                                                         | `runs-on`                                                    |
| -------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `hosted` | tutti i job di `infra.yml`, `cd-backend.yml`, `cd-web.yml`, `release.yml`, `backup.yml`, `monitoring.yml`, ogni job con `environment:`, `ci.yml` › `quality-gates` (Lighthouse) e `perf` (benchmark p99) | `ubuntu-latest` (runner GitHub effimeri)                     |
| `heavy`  | `ci.yml` › `e2e` (E2E cross-browser)                                                        | flotta, gruppo `github-runners`, label `github-runners-heavy` |
| `fleet`  | tutti gli altri: lint, typecheck, unit test, SAST, gitleaks, actionlint, `config-audit`, canary | flotta, gruppo `github-runners`, label `github-runners`       |

Espressione della flotta (per `heavy` cambia solo la label):

```yaml
runs-on: ${{ (github.event.pull_request.head.repo.fork || github.actor == 'dependabot[bot]' || vars.SELF_HOSTED_RUNNERS == 'false') && 'ubuntu-latest' || fromJSON('{"group":"github-runners","labels":["github-runners"]}') }}
```

- **Credenziali di produzione/infrastruttura mai sulla flotta:** token Cloudflare, Supabase, Chrome Web
  Store e Resend girano solo su runner GitHub-hosted, effimeri per costruzione.
- **PR da fork e run di `dependabot[bot]` → GitHub-hosted** (anche nei re-run, perché `github.actor`
  resta Dependabot). Il codice non fidato non tocca la flotta.
- **Gruppo + label:** un job non può finire su un runner self-hosted estraneo. La corsia `heavy` è
  ad ammissione controllata (pochi slot da 4 CPU per tutta l'organizzazione): solo l'E2E.
- **Gate a tempo su GitHub-hosted** (soglie invariate, cambia solo l'host):
  - Lighthouse: i punteggi Performance sono validi solo con `benchmarkIndex` ≥ 1000 (soglia di
    Lighthouse stesso); gli slot heavy della flotta misurano 369–916 e producono 0,69–0,92 su pagine
    che in locale fanno 0,98–1,0.
  - Benchmark `perf` (p99 < 5 ms, in locale 1,7 ms): su uno slot generale 17,8 ms; sulla corsia heavy
    6,7 ms e poi 13,5 ms senza altri job nostri in parallelo (mediana raddoppiata, uno stallo di
    474 ms, fallito anche il burst da 50 ms). Il test misura comunque 3 round da 1.000 eventi e
    applica il budget al migliore: l'interferenza aggiunge solo tempo, una regressione reale rallenta
    ogni round.
- **Kill switch:** `gh variable set SELF_HOSTED_RUNNERS --body false` riporta tutti i job della flotta
  su `ubuntu-latest` al run successivo; `gh variable delete SELF_HOSTED_RUNNERS` torna alla flotta.

## Requisiti della macchina runner

| Requisito                                    | Perché                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Linux x64, gruppo `github-runners`, label `github-runners` / `github-runners-heavy` | routing dei job `fleet` e `heavy` |
| Runner **effimero** (`./config.sh --ephemeral`) | un job per runner: niente segreti o file residui tra job (obbligatorio per `production`) |
| Docker utilizzabile dall'utente del runner   | gitleaks, Semgrep, actionlint girano in container (con `--user`, mai root)               |
| `git`, `curl`, `tar`, `zip`, `openssl`, `sha256sum` | step di release, smoke test, installazione di `gh`                                |
| `sudo` senza password (apt)                  | `playwright install --with-deps` installa le librerie di sistema dei browser a ogni job (E2E, Lighthouse, canary) |
| ≥ 8 GB di RAM per runner                     | la matrice E2E apre tre motori in parallelo                                                |
| `/dev/shm` ≥ 1 GiB nel container del runner  | Firefox e WebKit tengono lì i buffer IPC e con i 64 MiB di default di Docker crashano sotto carico. La flotta imposta 2 GiB (`shm_size` in `infra-runners`); il job `e2e` lo verifica come primo step e, se un runner torna ai 64 MiB, si ferma subito con un errore esplicito. |
| Accesso in uscita a GitHub, npm, Docker Hub/GHCR, endstep.cc | install, scansioni, canary |

La flotta dell'organizzazione (`Devhook-GmbH/infra-runners`) usa un'immagine minimale: **niente `gh`
né librerie dei browser**, liste apt vuote, `sudo` senza password. Per questo `.github/actions/setup`:

- con `playwright: "true"` esegue `playwright install --with-deps` (che lancia anche `apt-get update`)
  sia sui runner GitHub-hosted sia sulla flotta; i runner sono effimeri, nulla resta tra un job e l'altro;
- con `gh: "true"` scarica la GitHub CLI a versione fissa e ne verifica lo SHA-256 (aggiornamento:
  release ≥ 7 giorni, hash da `gh_<versione>_checksums.txt`).

Gli step che girano **prima** del checkout (verifica del commit nei workflow CD) non possono usare
azioni locali: usano `actions/github-script` pinnata invece di `gh`.

Node, pnpm, OpenTofu, Deno, Supabase CLI e `gh` sono installati a ogni job (tool cache o action),
quindi non vanno preinstallati.

## Sicurezza

- Il repository è privato; anche così le PR da fork sono instradate su GitHub-hosted (punto 1).
- I workflow CD (`cd-web`, `cd-backend`) partono solo da CI su **push** a `main` di questo repository:
  una PR da fork con branch chiamato `main` non può innescare un deploy.
- **Accesso al runner group come codice.** Il gruppo `github-runners` è gestito da OpenTofu in
  `Devhook-GmbH/infra-runners` (variabile `RUNNER_GROUP_REPOSITORIES`, gruppo `selected`): il
  repository deve comparire **lì**. Un'aggiunta manuale (`gh api -X PUT …/runner-groups/…`) è drift:
  il successivo apply di `infra-runners` la rimuove e i job della flotta restano in coda 24 ore senza
  errore. Procedura: skill `migrate-repo-to-fleet` di `infra-runners` (passo 0). Nel frattempo
  `SELF_HOSTED_RUNNERS=false` riporta tutto su GitHub-hosted.
- **Corsia heavy esclusiva:** i runner heavy hanno **solo** la label `github-runners-heavy`; mai
  combinarla con `github-runners` né usare label generiche (`self-hosted`, `linux`, `x64`), che
  farebbero occupare gli slot heavy a job leggeri.
- I job degli environment `production`, `chrome-web-store` e `infrastructure` (credenziali reali)
  girano solo su GitHub-hosted; sulla flotta arrivano solo token in sola lettura (`CONFIG_AUDIT_TOKEN`)
  e il `GITHUB_TOKEN` del job.

## Rollback

`gh variable set SELF_HOSTED_RUNNERS --body false` (vedi sopra). I job `hosted` non dipendono dalla
flotta.
