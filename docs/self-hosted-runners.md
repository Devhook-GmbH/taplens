# Runner GitHub Actions self-hosted

Tutti i job di tutti i workflow usano la stessa espressione `runs-on` (verificata da
`tools/ci-guard`, costante `RUNNER_EXPRESSION`):

```yaml
runs-on: ${{ fromJSON(github.event.pull_request.head.repo.fork && '"ubuntu-latest"' || vars.RUNNER_LABEL || '["self-hosted","linux","x64"]') }}
```

Ordine di risoluzione:

1. **PR da fork → runner GitHub-hosted.** Il codice non fidato non viene mai eseguito sulla nostra
   flotta (che ha accesso alla rete interna e, nei job di deploy, a credenziali di produzione).
2. **`vars.RUNNER_LABEL`**, se impostata. È un valore **JSON**: un array di label
   (`["self-hosted","linux","x64","taplens"]`) oppure una stringa JSON (`"ubuntu-latest"`, con le
   virgolette) per tornare temporaneamente ai runner GitHub-hosted senza toccare i workflow.
3. **Fallback**: `["self-hosted","linux","x64"]`. Il fallback è JSON valido per costruzione, quindi
   `fromJSON()` non fallisce mai a variabile vuota.

Un valore non JSON in `RUNNER_LABEL` fa fallire subito il workflow con un errore di espressione
(nessun job parte): è voluto, l'errore è visibile e non esegue nulla su runner sbagliati.

## Requisiti della macchina runner

| Requisito                                    | Perché                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Linux x64, label `self-hosted,linux,x64`     | label di default                                                                         |
| Runner **effimero** (`./config.sh --ephemeral`) | un job per runner: niente segreti o file residui tra job (obbligatorio per `production`) |
| Docker utilizzabile dall'utente del runner   | gitleaks, Semgrep, actionlint girano in container (con `--user`, mai root)               |
| `git`, `curl`, `tar`, `zip`, `openssl`, `sha256sum` | step di release, smoke test, installazione di `gh`                                |
| `sudo` senza password (apt)                  | `playwright install --with-deps` installa le librerie di sistema dei browser a ogni job (E2E, Lighthouse, canary) |
| ≥ 8 GB di RAM per runner                     | la matrice E2E apre tre motori in parallelo                                                |
| Accesso in uscita a GitHub, npm, Docker Hub/GHCR, Supabase, Cloudflare, Google APIs | install, deploy, release |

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
- Registra i runner a livello di **organizzazione** in un runner group limitato a questo repository.
  **Il repository deve essere autorizzato nel runner group**: se non lo è, i job restano in coda
  (`queued`) per 24 ore senza alcun errore e poi vengono annullati. Verifica e correzione (admin org):

  ```sh
  gh api orgs/<org>/actions/runner-groups --jq '.runner_groups[] | "\(.id) \(.name) \(.visibility)"'
  gh api orgs/<org>/actions/runner-groups/<id>/repositories --jq '.repositories[].full_name'
  gh api -X PUT orgs/<org>/actions/runner-groups/<id>/repositories/$(gh api repos/<owner>/<repo> --jq .id)
  ```

  In alternativa, temporaneamente: `gh variable set RUNNER_LABEL --body '"ubuntu-latest"'` (vedi
  Rollback). Se il gruppo è condiviso con altri repository, i runner **devono** essere effimeri.
- Usa runner effimeri (es. Actions Runner Controller su Kubernetes o VM usa-e-getta): i job degli
  environment `production`, `chrome-web-store` e `infrastructure` ricevono credenziali reali.

## Rollback

`gh variable set RUNNER_LABEL --body '"ubuntu-latest"'` riporta tutti i job sui runner GitHub-hosted
al prossimo run. `gh variable delete RUNNER_LABEL` torna al default self-hosted.
