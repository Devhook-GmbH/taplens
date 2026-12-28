# Setup di GitHub Secrets e Variables

Nessun segreto, URL di produzione, ID o dato aziendale vive nel codice: tutto viene iniettato dai
workflow tramite **GitHub Secrets** (`secrets.*`, valori riservati) e **GitHub Variables** (`vars.*`,
configurazione pubblica) e validato con Zod (`packages/shared/src/env/`) all'avvio di build e runtime.
Se una variabile manca o non è valida la build si ferma e mostra **solo il nome** della variabile.

> **Gate fail-fast.** Il primo step di ogni job che usa configurazione verifica che tutte le chiavi
> richieste siano valorizzate e, se ne manca anche una sola, termina subito con `exit 1` elencando
> **solo i nomi** mancanti. Finché i valori qui sotto non sono impostati, i workflow interessati
> (incluso CI e Release) falliscono di proposito al primo step. Le chiavi davvero opzionali sono
> marcate come tali nelle tabelle.

> Regola: le variabili `PUBLIC_*` e `WXT_*` finiscono nel bundle pubblico (sito ed estensione). Non
> devono mai contenere segreti.

## 1. Environments da creare (Settings → Environments)

| Environment        | Usato da                                              | Protezione consigliata                  |
| ------------------ | ----------------------------------------------------- | --------------------------------------- |
| `production`       | `cd-web.yml`, `cd-backend.yml`, `release.yml` (email), `backup.yml`, `monitoring.yml` | branch `main` soltanto |
| `chrome-web-store` | `release.yml` (pubblicazione)                         | branch `main` soltanto                  |
| `firefox-add-ons`  | `release.yml` (pubblicazione su AMO, con `ENABLE_AMO_SUBMIT=true`) | branch `main` soltanto |
| `edge-add-ons`     | `release.yml` (pubblicazione su Edge Add-ons, con `ENABLE_EDGE_SUBMIT=true`) | branch `main` soltanto |
| `infrastructure`   | `infra.yml` (apply)                                   | branch `main` soltanto                  |

> I **required reviewers** sugli environment di repository privati richiedono GitHub Enterprise: con il
> piano Team l'API risponde 422. I gate umani sono quindi nel processo: l'apply OpenTofu parte solo da
> `workflow_dispatch` con `apply=true` e il digest del plan revisionato (ADR-0012); la pubblicazione
> sul Chrome Web Store parte solo dal merge della release PR.

Code owners: `.github/CODEOWNERS` assegna ogni percorso (`*`) a **`@alscec`**, unico maintainer.
Verifica con `gh api repos/<owner>/<repo>/codeowners/errors` (nessun errore atteso). Il team
**`taplens-maintainers`** dell'organizzazione `Devhook-GmbH` (accesso *write*) serve solo come bypass
del ruleset di `main`, descritto qui sotto.

Protezione di `main` (ruleset **`main — trunk protection`**, attivo): niente cancellazione, niente
force push, storia lineare e status check obbligatorio **`CI passed`** (app GitHub Actions, id
15368). Ogni modifica entra **solo tramite pull request**, unita per **squash**, con almeno **1
approvazione**, revisione obbligatoria del **Code Owner** (`@alscec`), approvazione dell'**ultimo
push** (chi ha fatto l'ultimo push non può approvarlo da solo), approvazioni decadute a ogni nuovo
push e tutti i thread di revisione risolti. Nessun bypass per il ruolo *Repository admin*: l'unico
bypass è del team `taplens-maintainers` in modalità **solo pull request**. Non consente push diretti
su `main`, per nessuno, ma chi lo usa può unire una PR saltando **tutte** le regole di questo
ruleset, compresi lo status check `CI passed`, le approvazioni e la risoluzione dei thread (GitHub
registra il merge come bypass). Esiste perché il maintainer non può approvare le proprie PR: per lui
attendere `CI passed` verde e risolvere i thread prima del merge è quindi un **obbligo di processo**,
non una protezione imposta da GitHub. Per renderlo imposto, sposta lo status check in un ruleset
separato senza bypass (da quel momento nemmeno il maintainer può unire con la CI rossa). Per chiunque
altro, PR di release-please e Dependabot comprese, tutte le regole restano obbligatorie.

Impostazioni di sicurezza del repository (Settings → Code security, attive): alert e security update
di Dependabot, secret scanning con push protection, validity checks e pattern non-provider; in
Settings → Actions, **pinning SHA obbligatorio** per tutte le action.

## 2. Secrets (Settings → Secrets and variables → Actions → Secrets)

Definiscili a livello di **repository** (servono anche ai job di plan/CI che non usano environment).

| Nome                              | Usato in                        | Come ottenerlo / formato                                                                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`            | `cd-web.yml`, `infra.yml`       | Cloudflare → My Profile → API Tokens → Custom token. Permessi: _Account · Cloudflare Pages · Edit_; _Zone · Zone · Read_, _Zone · DNS · Edit_, _Zone · Zone Settings · Edit_, _Zone · Single Redirect · Edit_ (o _Zone Rulesets · Edit_) limitati alla zona `taplens.it`. |
| `TOFU_STATE_R2_ACCESS_KEY_ID`     | `infra.yml`, `backup.yml`       | Cloudflare → R2 → Manage API tokens → token _Object Read & Write_ limitato al bucket dello state. Lo stesso token scrive i backup cifrati del database sotto il prefisso `supabase-backups/` dello stesso bucket (ADR-0057): nessun token in più. |
| `TOFU_STATE_R2_SECRET_ACCESS_KEY` | `infra.yml`, `backup.yml`       | Come sopra (secret key del token R2).                                                                                                                                                                                                                                     |
| `TOFU_STATE_PASSPHRASE`           | `infra.yml`                     | Passphrase ≥ 16 caratteri (consigliati 32+ casuali) per la cifratura client-side di state e plan. **Salvala anche nel password manager aziendale**: se la perdi, lo state non è più leggibile.                                                                            |
| `SUPABASE_ACCESS_TOKEN`           | `infra.yml`, `cd-backend.yml`, `backup.yml` | supabase.com → Account → Access Tokens.                                                                                                                                                                                                                                   |
| `SUPABASE_DB_PASSWORD`            | `infra.yml`, `cd-backend.yml`, `backup.yml` | Password Postgres del progetto (generala casuale, 32+ caratteri).                                                                                                                                                                                                         |
| `ADMIN_EMAILS`                    | `cd-backend.yml`                | Email degli amministratori della dashboard `/admin`, separate da virgola (es. `ops@…,cto@…`). È un dato personale, per questo è un Secret. Lista vuota = nessun amministratore (fail closed). Gli stessi indirizzi ricevono l'avviso di nuovo bug report (Edge Function `bug-report-ingest`, via Resend: solo il riferimento del report e il link a `/admin`, mai il contenuto; ADR-0044). Vedi §5 punto 7.                                                     |
| `RESEND_API_KEY`                  | `infra.yml` (SMTP dei codici di accesso), `release.yml` (email changelog), `cd-backend.yml` (Edge Function `updates`: e-mail di conferma e iscrizione, ADR-0027) | resend.com → API Keys → _Full access_ (necessario per i Broadcast). Formato `re_…`. Nel workflow infra è la password SMTP di Supabase Auth per i codici OTP dell'account facoltativo (ADR-0017), usata solo con `ENABLE_ACCOUNT_SYNC=true`.                                                                                                                                                                                       |
| `CWS_CLIENT_ID`                   | `release.yml` (Chrome Web Store) | Client ID OAuth 2.0 di tipo _Desktop app_ del progetto Google Cloud del proprietario dell'estensione (`<num>-<hash>.apps.googleusercontent.com`). Vedi §4. |
| `CWS_CLIENT_SECRET`               | `release.yml` (Chrome Web Store) | Client secret dello stesso client OAuth. Vedi §4. |
| `CWS_REFRESH_TOKEN`               | `release.yml` (Chrome Web Store) | Refresh token dell'account proprietario dell'estensione, scope `https://www.googleapis.com/auth/chromewebstore`. Vedi §4. |
| `AMO_JWT_ISSUER`                  | `release.yml` (Firefox Add-ons) | addons.mozilla.org → Developer Hub → Tools → Manage API Keys → _JWT issuer_ (`user:<id>:<n>`). Serve solo con `ENABLE_AMO_SUBMIT=true`: definiscilo nell'environment `firefox-add-ons`. |
| `AMO_JWT_SECRET`                  | `release.yml` (Firefox Add-ons) | Stessa pagina, _JWT secret_ (64 caratteri esadecimali). Solo nell'environment `firefox-add-ons`. |
| `EDGE_CLIENT_ID`                  | `release.yml` (Edge Add-ons) | Partner Center → Microsoft Edge → Publish API → _Create API credentials_ → **Client ID**. Serve solo con `ENABLE_EDGE_SUBMIT=true`: definiscilo nell'environment `edge-add-ons`. |
| `EDGE_API_KEY`                    | `release.yml` (Edge Add-ons) | Stessa pagina, **API key** (scade: Partner Center mostra la data, rinnovala prima). Solo nell'environment `edge-add-ons`. |
| `CONFIG_AUDIT_TOKEN`              | `config-audit.yml`              | Fine-grained PAT (o token di una GitHub App) limitato a **questo** repository, permessi **solo lettura**: _Secrets_, _Variables_, _Environments_, _Metadata_. Serve allo smoke test della configurazione (§8) per leggere i **nomi** di Secrets/Variables: l'API non restituisce mai i valori dei Secrets. Scadenza consigliata ≤ 1 anno, con promemoria di rinnovo. |
| `PULSE_API_KEY`                   | `cd-web.yml`, `cd-backend.yml` (finestra di manutenzione Devhook Pulse durante il deploy) | **Opzionale.** Devhook Pulse → Developer settings → API key di workspace (`dp_live_…`, piano Pro o Business), progetto `taplens`, scope `monitors:read` + `maintenance:trigger` (l'endpoint MCP autentica ogni richiesta con `monitors:read`: senza, HTTP 403); scadenza consigliata ≤ 365 giorni. Non impostata = il deploy procede senza finestra (notice nel log). |
| `PULSE_MONITORS_API_KEY`          | `monitoring.yml` (monitor Pulse come codice, ADR-0057) | Devhook Pulse → Developer settings → API key di workspace (`dp_live_…`), progetto `taplens`, scope `monitors:read` + `monitors:write`. Chiave **separata** da `PULSE_API_KEY`: i deploy restano in sola lettura. Richiesta solo con `ENABLE_PULSE_RECONCILE=true`. Scadenza ≤ 365 giorni. |
| `PULSE_BACKUP_HEARTBEAT_URL`      | `backup.yml` (heartbeat del backup notturno) | **Opzionale** (fail-open: senza, nessun ping e un notice). Ingest URL del monitor CRON `taplens prod · nightly DB backup (R2, restore-verified)`, creato dal reconciler dei monitor Pulse (ADR-0057): l'URL **è** la credenziale. Pulse lo mostra una volta alla creazione (il reconciler non lo stampa): rivelalo dalla console Pulse (o `get_monitor_ingest_url`, solo admin) e `gh secret set PULSE_BACKUP_HEARTBEAT_URL`. |
| `PULSE_RETENTION_HEARTBEAT_URL`   | `backup.yml` (heartbeat del controllo retention GDPR) | **Opzionale**, come sopra, per il monitor CRON `taplens prod · GDPR retention purges (pg_cron)`. |
| `METRICS_BEARER_TOKEN`            | `cd-backend.yml` (endpoint metriche in sola lettura, ADR-0065) | Token **dedicato** per l'Edge Function `metrics`: almeno 32 caratteri casuali (`openssl rand -hex 32`), mai riusato altrove e mai la service role key o la anon key. Lo conoscono solo questo secret e lo scraper autorizzato, che lo invia come `Authorization: Bearer`. Richiesto solo con `ENABLE_METRICS_ENDPOINT=true`. Rotazione: nuovo valore qui, poi il deploy backend, poi lo scraper (vedi `docs/metrics-endpoint.md`). |

I tre `CWS_*` vanno a livello di **repository**: il gate fail-fast che li controlla gira nel job
`release-please`, che non usa environment. Il job di pubblicazione resta comunque protetto
dall'environment `chrome-web-store` (reviewer obbligatorio) e li riceve solo nell'`env` del suo step.

## 3. Variables (Settings → Secrets and variables → Actions → Variables)

Tutte a livello di **repository**.

### Landing page (`apps/web`) — pubbliche, finiscono nell'HTML

| Nome                           | Esempio / formato                                      | Note                     |
| ------------------------------ | ------------------------------------------------------ | ------------------------ |
| `PUBLIC_SITE_URL`              | `https://taplens.it`                                   | https, senza `/` finale  |
| `PUBLIC_CHROME_WEB_STORE_URL`  | `https://chromewebstore.google.com/detail/<slug>/<id>` | link dei CTA             |
| `PUBLIC_FIREFOX_ADD_ONS_URL`   | `https://addons.mozilla.org/addon/<slug>/`             | CTA da Firefox           |
| `PUBLIC_COMPANY_LEGAL_NAME`    | `Devhook S.r.l.`                                       | footer, privacy, JSON-LD |
| `PUBLIC_COMPANY_VAT_ID`        | `IT` + 11 cifre                                        | validato da regex        |
| `PUBLIC_COMPANY_ADDRESS`       | `Via …, CAP Città (PR), Italia`                        | sede legale              |
| `PUBLIC_COMPANY_REA`           | `XX-123456`                                            | opzionale                |
| `PUBLIC_COMPANY_SHARE_CAPITAL` | `€ 10.000 i.v.`                                        | opzionale                |
| `PUBLIC_COMPANY_URL`           | `https://<sito Devhook>`                               | link "Un prodotto di …"  |
| `PUBLIC_CONTACT_EMAIL`         | `hello@…`                                              | contatti                 |
| `PUBLIC_PRIVACY_EMAIL`         | `privacy@…`                                            | richieste GDPR           |
| `PUBLIC_SOURCE_REPO_URL`       | `https://github.com/<org>/<repo>`                      | opzionale: menzione open source (Apache-2.0), link al codice (footer, header su desktop, JSON-LD, `llms.txt`) e segnalazione privata in `security.txt`; non impostata = nascosta. Impostarla solo quando il repository è pubblico |

### Estensione (`apps/extension`) — pubbliche, compilate nello zip

| Nome                           | Esempio / formato                                 | Note                                                            |
| ------------------------------ | ------------------------------------------------- | --------------------------------------------------------------- |
| `WXT_SITE_URL`                 | `https://taplens.it`                              | link "Sito web" nel popup                                       |
| `WXT_API_BASE_URL`             | `https://<ref>.supabase.co/functions/v1`          | Edge Functions                                                  |
| `WXT_SUPABASE_URL`             | `https://<ref>.supabase.co`                       |                                                                 |
| `WXT_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…`                                | chiave **pubblicabile** (protetta da RLS). Mai la service-role. La build rifiuta chiavi `sb_secret_…`/service-role. |
| `WXT_FIREFOX_ADDON_ID`         | `taplens@<tuo-dominio>` oppure `{uuid}`           | ID add-on Firefox (AMO). Richiesto in CI e in `release.yml`: il linter Mozilla lo esige per MV3 e lo zip Firefox non si costruisce senza (`wxt.config.ts`). Scegline uno stabile: non va più cambiato dopo la prima pubblicazione. |

> **Pagina di supporto.** "Copia e apri la pagina di supporto" (popup, finestra della segnalazione)
> apre `WXT_SITE_URL` + `/support` nella lingua del popup: il link è derivato, non configurabile
> (ADR-0044). La vecchia `WXT_BUG_REPORT_URL` non esiste più: nelle build fino alla 0.4.0 puntava alla
> Edge Function, che ora reindirizza le visite del browser a `/support`.

> **Credito dell'editore nella dashboard.** `WXT_COMPANY_NAME` e `WXT_COMPANY_URL` (footer della
> dashboard dell'estensione, validate da `ExtensionEnvSchema`) non sono nuove Variables: in `ci.yml` e
> `release.yml` vengono da `vars.PUBLIC_COMPANY_LEGAL_NAME` e `vars.PUBLIC_COMPANY_URL`, gli stessi valori
> della landing. In locale vanno in `apps/extension/.env` (vedi `.env.example`).

> **Dashboard admin.** `WXT_SUPABASE_URL` e `WXT_SUPABASE_PUBLISHABLE_KEY` alimentano anche la pagina
> `/admin` del sito (`PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `ci.yml` e
> `cd-web.yml`): stesso progetto Supabase, un'unica fonte di verità, nessuna variabile in più.
> In locale aggiungile a `apps/web/.env` (vedi `.env.example`).

### Infrastruttura (`infra/`, OpenTofu)

| Nome                     | Esempio / formato                                                        | Note                                                     |
| ------------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID`  | 32 caratteri hex                                                         | Cloudflare dashboard → overview                          |
| `SITE_DOMAIN`            | `taplens.it`                                                             | zona già presente su Cloudflare                          |
| `CF_PAGES_PROJECT`       | `taplens-web`                                                            | nome progetto Pages (creato da OpenTofu)                 |
| `TOFU_STATE_BUCKET`      | `devhook-tofu-state`                                                     | bucket R2 dello state (bootstrap manuale, §5)            |
| `ENABLE_SUPABASE`        | `true` / `false`                                                         | crea il progetto Supabase via OpenTofu                   |
| `SUPABASE_ORG_ID`        | slug organizzazione                                                      | richiesto se `ENABLE_SUPABASE=true`                      |
| `EMAIL_DNS_RECORDS_JSON` | `[{"name":"resend._domainkey.taplens.it","type":"TXT","content":"p=…"}]` | record DNS forniti da Resend (SPF/DKIM/MX); default `[]` |
| `ENABLE_ACCOUNT_SYNC`    | `true` / non impostata                                                   | opzionale, **spenta di default**. Account gratuito + sync (ADR-0017): con `true` OpenTofu configura Supabase Auth (OTP a 6 cifre via SMTP Resend, con `SUPABASE_PROJECT_REF`, `RESEND_API_KEY`, `RESEND_FROM`) il sito mostra la sezione account della privacy policy (`PUBLIC_ACCOUNT_SYNC`) e l'estensione viene costruita con la UI dell'account (`WXT_ACCOUNT_SYNC`, costante di build: spenta, il codice non entra nel bundle). Ordine di accensione: ADR-0017. |

### Backend (`supabase/`)

| Nome                        | Esempio / formato                          | Note                                                    |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------- |
| `SUPABASE_PROJECT_REF`      | `abcdefghijklmnop`                         | output `supabase_project_ref` di OpenTofu; usato anche da `infra.yml` per le impostazioni Auth dell'account (ADR-0017) |
| `ENABLE_BACKEND_DEPLOY`     | `true`                                     | finché non è `true` il workflow backend non parte       |
| `TELEMETRY_ALLOWED_ORIGINS` | `chrome-extension://<CHROME_EXTENSION_ID>,moz-extension://*` | CORS di `telemetry-ingest` e `bug-report-ingest` (separati da virgola). Una voce per ogni ID di estensione Chromium pubblicata (Chrome Web Store; Edge Add-ons assegna un ID **diverso**: aggiungilo dopo la prima pubblicazione). `moz-extension://*` accetta Firefox, che dà a ogni installazione un UUID casuale (ADR-0044). Il controllo dell'origine è un filtro CORS, non un'autenticazione: nessun sito web serve qui. |

### Runner (tutti i workflow)

| Nome           | Esempio / formato                                           | Note                                                                                                                           |
| -------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `SELF_HOSTED_RUNNERS` | `false` per disattivare la flotta | opzionale; non impostata (o qualsiasi valore ≠ `false`) = job di CI sulla flotta self-hosted. `false` = kill switch: tutti i job della flotta tornano su `ubuntu-latest` senza commit. I job con credenziali sono sempre GitHub-hosted. Vedi `docs/self-hosted-runners.md` |
| `ENABLE_DEPENDENCY_REVIEW` | `true` / non impostata | opzionale, **spenta di default**. Con `true` gira il job `Dependency review (PR)` di `ci.yml` (vulnerabilità high+ e licenze GPL-3.0/AGPL-3.0 nelle PR). Su un repo privato richiede GitHub Code Security attivo (Settings → Code security), altrimenti l'API del dependency graph risponde 403. Spenta: resta il `pnpm audit` completo su ogni PR e push. |

### Chrome Web Store (`release.yml`)

| Nome                             | Esempio / formato                                                               | Note                                                      |
| -------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `CHROME_EXTENSION_ID`            | 32 lettere a–p                                                                  | dal Developer Dashboard dopo il primo upload              |
| `CHROME_PUBLISHER_ID`            | UUID publisher                                                                  | Developer Dashboard → Account                             |
| `CHROME_PUBLISH_TYPE`            | `DEFAULT_PUBLISH` o `STAGED_PUBLISH`                                            | opzionale; `STAGED_PUBLISH` = pubblichi tu dopo la review |

### Firefox Add-ons (`release.yml`)

| Nome                | Esempio / formato      | Note |
| ------------------- | ---------------------- | ---- |
| `ENABLE_AMO_SUBMIT` | `true` / non impostata | opzionale, **spenta di default**. Con `true` il job `publish-firefox` carica su AMO il pacchetto Firefox e l'archivio sorgenti di ogni release (servono `AMO_JWT_ISSUER`/`AMO_JWT_SECRET` nell'environment `firefox-add-ons`). Da accendere dopo la prima pubblicazione manuale (scheda AMO creata a mano, con i pacchetti allegati alla GitHub Release). |

### Microsoft Edge Add-ons (`release.yml`)

| Nome                 | Esempio / formato      | Note |
| -------------------- | ---------------------- | ---- |
| `ENABLE_EDGE_SUBMIT` | `true` / non impostata | opzionale, **spenta di default**. Con `true` il job `publish-edge` carica su Edge Add-ons lo stesso zip Chromium del Chrome Web Store e lo invia alla certificazione (servono `EDGE_PRODUCT_ID` e, nell'environment `edge-add-ons`, `EDGE_CLIENT_ID`/`EDGE_API_KEY`). Da accendere dopo la prima pubblicazione manuale in Partner Center. |
| `EDGE_PRODUCT_ID`    | GUID del prodotto      | Partner Center → Microsoft Edge → la scheda dell'estensione → _Product ID_ (non è l'ID dell'estensione). Richiesta solo dal job `publish-edge`. |

> **Ripubblicare un solo store.** `gh workflow run release.yml --ref main -f tag=extension-vX.Y.Z -f only=<chrome|firefox|edge>`
> riprova solo quello store con gli zip già allegati alla GitHub Release (checksum verificati con
> `SHA256SUMS`, nessuna ricostruzione). `only=all` ricostruisce e ripubblica su tutti gli store
> abilitati; `only=email` reinvia solo l'e-mail del changelog.

### Catalogo metagame (`update-metagame.yml`, ADR-0019)

| Nome                  | Esempio / formato                         | Note |
| --------------------- | ----------------------------------------- | ---- |
| `METAGAME_SOURCE_URL` | `https://feed.example/archetypes.json` / non impostata | opzionale. Feed **con licenza** che pubblica le firme degli archetipi nello stesso formato di `scripts/metagame/archetypes.source.json` (schema `MetagameSourceSchema`). Non impostata = sorgente curata nel repository. La legalità delle carte arriva sempre dall'API pubblica di Scryfall. Mai siti senza permesso di uso automatico. |

### Devhook Pulse: manutenzione durante i deploy (`cd-web.yml`, `cd-backend.yml`) e monitor come codice (`monitoring.yml`)

Ogni deploy apre una finestra di manutenzione Pulse sui monitor di ciò che sta pubblicando (si chiude
alla fine del job, o da sola dopo 15 minuti), così il deploy non genera falsi allarmi di downtime. La
chiamata va all'endpoint MCP documentato di Pulse (`tools/call` `start_maintenance` /
`stop_maintenance`) dalla action `.github/actions/pulse-maintenance`. **Fail-open:** con una di queste
chiavi vuota, o con Pulse irraggiungibile, il deploy procede e il log riporta un notice/warning.

| Nome                        | Esempio / formato                                      | Note |
| --------------------------- | ------------------------------------------------------ | ---- |
| `PULSE_MCP_URL`             | `https://<host di Pulse>/api/mcp`                      | opzionale per i deploy (non impostata = nessuna finestra); richiesta da `monitoring.yml`. Endpoint MCP di Pulse (https). |
| `PULSE_WEB_MONITOR_IDS`     | `<uuid>,<uuid>`                                        | opzionale; ID dei monitor della landing (sito e redirect www), da `list_monitors` di Pulse. Vuota = nessuna finestra per `cd-web.yml`. |
| `PULSE_BACKEND_MONITOR_IDS` | `<uuid>,<uuid>,<uuid>,<uuid>,<uuid>`                   | opzionale; ID dei monitor delle Edge Functions Supabase (le cinque: `telemetry-ingest`, `bug-report-ingest`, `admin-api`, `updates`, `metrics`). Vuota = nessuna finestra per `cd-backend.yml`. `monitoring.yml` confronta entrambe le liste con i gruppi dichiarati in `tools/monitoring/src/monitors.ts` e, se divergono, stampa il comando `gh variable set` esatto. |
| `ENABLE_PULSE_RECONCILE`    | `true` / non impostata                                 | opzionale, **spenta di default**. Con `true` `monitoring.yml` allinea il progetto Pulse `taplens` a `tools/monitoring/src/monitors.ts` (al push della dichiarazione, ogni giorno alle 06:29 UTC, o a mano con `mode=plan`/`apply`): adotta i monitor per nome, crea i mancanti, non cancella mai. Richiede `PULSE_MONITORS_API_KEY`. |

### Backup del database e retention GDPR (`backup.yml`, ADR-0057)

Ogni notte alle 04:47 UTC, dopo i purge di pg_cron: dump logico del database, ripristino di prova su uno
stack locale costruito dalle migration del commit, cifratura `age` verso una chiave **pubblica**
(la CI non può mai leggere un backup) e upload su R2 nel bucket `TOFU_STATE_BUCKET`, prefisso
`supabase-backups/<SUPABASE_PROJECT_REF>/`, retention 30 giorni (gli ultimi 7 sempre tenuti). Un secondo
job verifica che i purge GDPR siano girati e che nessun dato superi la sua finestra. Usa le credenziali
già esistenti (`SUPABASE_*`, `TOFU_STATE_R2_*`, `CLOUDFLARE_ACCOUNT_ID`). Runbook: `docs/backup-restore.md`.

| Nome                   | Esempio / formato                 | Note |
| ---------------------- | --------------------------------- | ---- |
| `BACKUP_AGE_RECIPIENT` | `age1…` (62 caratteri)            | chiave **pubblica** `age` dei backup (non è un segreto). `age-keygen -o taplens-backup.key` genera la coppia: la chiave privata (`AGE-SECRET-KEY-…`) va **solo** nel password manager aziendale (senza, i backup sono illeggibili); la riga `Public key:` va qui. |
| `ENABLE_DB_BACKUP`     | `true` / non impostata            | opzionale, **spenta di default**. Con `true` girano backup e controllo retention, e `monitoring.yml` riattiva i due heartbeat Pulse (finché è spenta restano in pausa e non possono allarmare). |

### Endpoint metriche in sola lettura (`metrics`, ADR-0065)

L'Edge Function `metrics` espone in formato testuale Prometheus solo **aggregati** (conteggi e timestamp, mai
dati personali) ricalcolati da pg_cron ogni 5 minuti, per uno scraper esterno autorizzato con un bearer token
dedicato (`METRICS_BEARER_TOKEN`, §2). Spenta, risponde 404 a qualsiasi richiesta. Dettagli: `docs/metrics-endpoint.md`.

| Nome                      | Esempio / formato      | Note |
| ------------------------- | ---------------------- | ---- |
| `ENABLE_METRICS_ENDPOINT` | `true` / non impostata | opzionale, **spenta di default**. Con `true` il deploy backend (`cd-backend.yml`) accende l'endpoint e richiede `METRICS_BEARER_TOKEN`; spenta (o tolta) l'endpoint torna a rispondere 404 al deploy successivo. |

### Email changelog (Resend)

| Nome                    | Esempio / formato              | Note                                                   |
| ----------------------- | ------------------------------ | ------------------------------------------------------ |
| `RESEND_SEGMENT_ID`     | ID del segment iscritti        | resend.com → Audience → Segments. Lo usano il changelog (`release.yml`) e l'iscrizione con double opt-in dalla landing (`cd-backend.yml` → Edge Function `updates`, ADR-0027) |
| `RESEND_FROM`           | `TapLens <updates@taplens.it>` | dominio verificato su Resend; formato `Nome <indirizzo>` obbligatorio (è anche il mittente dei codici di accesso, `infra.yml`, e delle e-mail di conferma dell'iscrizione, `cd-backend.yml`) |
| `RELEASE_EMAIL_DRY_RUN` | `true` / `false`               | opzionale; `true` per provare la release senza inviare |

## 4. Chrome Web Store (OAuth 2.0 con refresh token)

L'account sviluppatore è un **publisher individuale** (niente Group Publisher), quindi il Web Store non
accetta un service account: la pubblicazione usa le credenziali OAuth del proprietario
dell'estensione (ADR-0011). A ogni release `tools/release` (`submit-chrome`) scambia il refresh
token con un access token valido circa 1 ora e lo passa a `wxt-publish-extension` (Chrome Web Store
API v2) solo nell'ambiente del processo figlio: non viene mai stampato né passa dalla shell. Mai
`wxt submit`: quell'alias carica prima `wxt.config.ts`, che senza le variabili `WXT_*` di build esce
con codice 1 senza messaggio (release 0.3.0; test in `tools/ci-guard`).

Se la pubblicazione fallisce, si corregge su `main` e si rilancia la stessa release: Actions → *Release ·
Extension* → *Run workflow* con `tag` = `extension-vX.Y.Z`. Il pacchetto viene ricostruito dal tag, mentre
gli strumenti di pubblicazione vengono da `main`: non serve una nuova versione.
Se fallisce solo l'email del changelog, rilanciare con `only` = `email`: riparte solo l'invio
(idempotente per tag, la bozza già creata su Resend viene riusata) e gli store non vengono toccati. In
caso di errore il log riporta il JSON completo di Resend (`name`, `statusCode`, `message`, ripulito da
e-mail e token).

1. **Primo upload manuale** dello zip dal [Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   (il Web Store richiede che l'item esista): annota `CHROME_EXTENSION_ID` e `CHROME_PUBLISHER_ID`.
2. Con l'account Google **proprietario dell'estensione**, in un progetto Google Cloud: abilita la
   _Chrome Web Store API_ e configura la schermata di consenso OAuth (tipo _External_).
   **Portala allo stato _In production_**: con l'app in _Testing_ Google fa scadere i refresh token
   dopo 7 giorni e la release successiva fallirebbe con `invalid_grant`.
3. Crea un client OAuth 2.0 di tipo **Desktop app** → `CWS_CLIENT_ID` e `CWS_CLIENT_SECRET`.
4. Genera il refresh token da una macchina fidata, accedendo con l'account **proprietario**
   (flusso loopback per client _Desktop app_; il vecchio flusso `oob` di `wxt submit init` è bloccato
   da Google). Apri nel browser, sostituendo `<CLIENT_ID>`:

   ```text
   https://accounts.google.com/o/oauth2/v2/auth?response_type=code&access_type=offline&prompt=consent&scope=https://www.googleapis.com/auth/chromewebstore&redirect_uri=http://127.0.0.1:8818&client_id=<CLIENT_ID>
   ```

   Dopo il consenso il browser va su `http://127.0.0.1:8818/?code=…` (la pagina non carica: è normale);
   copia il valore di `code` e scambialo subito (vale pochi minuti). I valori si leggono da prompt
   silenziosi, non finiscono nella shell history né negli argomenti dei processi:

   ```sh
   read -rs "CID?client id: " ; read -rs "CSEC?client secret: " ; read -rs "CODE?code: "   # zsh
   # bash: read -rsp 'client id: ' CID ; read -rsp 'client secret: ' CSEC ; read -rsp 'code: ' CODE
   printf 'grant_type=authorization_code&redirect_uri=http://127.0.0.1:8818&client_id=%s&client_secret=%s&code=%s' \
     "$CID" "$CSEC" "$CODE" | curl -s https://oauth2.googleapis.com/token --data @- | jq -r .refresh_token
   unset CID CSEC CODE
   ```

   Il valore stampato è `CWS_REFRESH_TOKEN`: incollalo direttamente in `gh secret set CWS_REFRESH_TOKEN`
   e non salvarlo altrove.
5. Imposta i tre Secrets (§2) con `gh secret set <NOME>` (valore richiesto in modo interattivo).
6. Verifica con `pnpm config:check --workflow release.yml`.

**Rotazione / revoca.** Il refresh token vale finché non viene revocato (Account Google → Sicurezza →
App di terze parti) o finché non resta inutilizzato per 6 mesi.
Se il job fallisce con `invalid_grant` rigeneralo (punto 4); con `invalid_client` ruota il client
secret nella console Google Cloud e aggiorna `CWS_CLIENT_SECRET`. In caso di sospetta compromissione:
revoca il token, ruota il client secret, aggiorna entrambi i Secrets.

## 5. Bootstrap una tantum (ordine)

1. Zona `taplens.it` attiva su Cloudflare (nameserver delegati).
2. Bucket R2 per lo state: `npx wrangler r2 bucket create <TOFU_STATE_BUCKET>` + token R2 dedicato.
3. Inserisci tutti i Secrets e le Variables sopra.
4. Esegui `Infra · OpenTofu` (workflow_dispatch, `apply` non spuntato) e rivedi il plan nel job summary;
   poi rilancialo su `main` con `apply` spuntato e `plan_digest` = il digest mostrato (ADR-0012).
5. Con `ENABLE_SUPABASE=true`: copia l'output `supabase_project_ref` in `SUPABASE_PROJECT_REF`,
   prendi URL e publishable key dal dashboard Supabase (`WXT_SUPABASE_*`), poi `ENABLE_BACKEND_DEPLOY=true`.
6. Resend: verifica il dominio, copia i record in `EMAIL_DNS_RECORDS_JSON`, riesegui l'infra.
7. Dashboard admin (`/admin`): servono **entrambe** le condizioni (ADR-0007).
   - Inserisci l'email in `ADMIN_EMAILS` e riesegui `CD · Backend` (aggiorna i secret delle funzioni).
   - Crea l'utente (Supabase → Authentication → Add user, email confermata, password forte) e
     assegnagli il ruolo dal SQL editor — `app_metadata` è scrivibile solo con la service role:

     ```sql
     update auth.users
        set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'
      where email = '<email-amministratore>';
     ```

   Per revocare: togli l'email da `ADMIN_EMAILS` **e** rimuovi il ruolo
   (`raw_app_meta_data - 'role'`). Il ruolo entra nel JWT al successivo refresh (≤ 1 ora).

## 6. Impostazione rapida da CLI

```sh
# Secrets (il valore viene chiesto in modo interattivo, non resta nella shell history)
gh secret set CLOUDFLARE_API_TOKEN
gh secret set TOFU_STATE_PASSPHRASE
# Variables
gh variable set PUBLIC_SITE_URL --body "https://taplens.it"
gh variable set SITE_DOMAIN --body "taplens.it"
```

## 7. Sviluppo locale

Copia `apps/web/.env.example` → `apps/web/.env` e `apps/extension/.env.example` → `apps/extension/.env`
(file ignorati da git). Usa valori locali/fittizi; non copiare mai valori di produzione riservati.

L'estensione carica la configurazione con WXT: prima `.env`, poi sopra i file della modalità
(`.env.production[.local]` per `pnpm build`, `.env.development[.local]` per `pnpm dev:extension`). Le
variabili già impostate nella shell vincono sempre. Una build con `WXT_SITE_URL` locale funziona
(verify, E2E): la build lo segnala con un avviso, e il background non chiede il catalogo al sito
locale (usa il seed incluso, ADR-0038). Per caricare in Chrome o Firefox una build contro il sito
pubblico, copia i valori **pubblici** (`WXT_*`, le stesse GitHub Variables della CI) in
`apps/extension/.env.production.local`, ignorato da git. Poi `pnpm --filter @taplens/extension build`
produce `.output/chrome-mv3` e `.output/firefox-mv3`.

**ID stabile per la build non pacchettizzata (facoltativo, ADR-0056).** Senza `key` nel manifest,
Chromium ricava l'ID di un'estensione caricata da cartella dal **percorso** della cartella: un'altra
cartella è un altro ID, quindi un altro storage (vuoto). Per fissarlo, genera una volta una coppia di
chiavi solo per lo sviluppo (non quella del Chrome Web Store, che darebbe lo stesso ID della copia
installata dallo store) e metti la chiave **pubblica** in `apps/extension/.env.production.local` (o
`.env.development.local` per `pnpm dev:extension`):

```sh
openssl genrsa 2048 > ~/.config/taplens-dev-key.pem   # privata: resta fuori dal repo
echo "TAPLENS_DEV_MANIFEST_KEY=$(openssl rsa -in ~/.config/taplens-dev-key.pem -pubout -outform DER | base64 -w0)"
```

`TAPLENS_DEV_MANIFEST_KEY` (senza prefisso `WXT_`: non finisce nel bundle né nell'archivio sorgenti AMO)
entra solo nel manifest delle build Chromium. **Non** è una GitHub Variable: una build in CI la
rifiuta, e `wxt zip` la toglie sempre dal manifest (lo store assegna il suo ID). Attenzione: la prima
build con la chiave ha un ID nuovo. Prima di caricarla esporta un backup (Impostazioni → Esporta
backup), poi importalo nella nuova copia.

Il typecheck (`pnpm typecheck`, hook pre-push) **non** richiede alcun `.env`: la validazione della
configurazione scatta solo in `dev`, `build` e `preview`. Se dopo un `git pull` la build locale segnala
una variabile `missing`, confronta il tuo `.env` con il `.env.example` aggiornato (si stampano solo i nomi):

```sh
diff <(sed -n 's/=.*//p' apps/web/.env.example | sort) <(sed -n 's/=.*//p' apps/web/.env | sort)
```

## 8. Smoke test della configurazione GitHub (`pnpm config:check`)

Verifica **prima** di lanciare build o deploy che su GitHub esistano tutte le chiavi richieste. Le
chiavi non sono in una lista mantenuta a mano: vengono ricavate dagli step _Fail-fast_ dei workflow
(stessa fonte del gate), quindi aggiungere una chiave a un workflow la aggiunge automaticamente al
controllo.

```sh
gh auth login                                   # una volta; serve accesso admin/maintain al repository
pnpm config:check                               # tutti i workflow
pnpm config:check --workflow cd-web.yml         # solo ciò che serve a quel deploy
pnpm config:check --repo <owner>/<repo>         # repository esplicito (default: quello del checkout)
```

Per ogni job con gate controlla che ogni chiave:

- esista a livello di repository, organizzazione o nell'**environment del job** (precedenza GitHub);
- sia del **tipo giusto**: un valore riservato salvato come Variable invece che come Secret viene segnalato;
- non sia vuota (Variables) e non stia solo in un environment che il job non vede.

I job disattivati da un flag (`ENABLE_BACKEND_DEPLOY ≠ true`) risultano _skipped_; le chiavi
condizionali (`ENABLE_SUPABASE=true` → `SUPABASE_*`) sono richieste solo se il flag è attivo.

Exit code: `0` tutto configurato, `1` chiavi mancanti/errate, `2` errore d'uso o token senza permessi.
**Non stampa mai valori**: dei Secrets l'API restituisce solo i nomi, e i valori delle Variables vengono
ridotti a due booleani (vuota / uguale a `true`) da `gh --jq` prima di arrivare allo script.

In CI lo stesso controllo gira nel workflow **`SRE · Configuration audit`** (`config-audit.yml`): ogni
giorno, a ogni push su `main` che tocca i workflow o questo documento, e on demand (input opzionale
`workflow`). Richiede il secret `CONFIG_AUDIT_TOKEN` (§2): il `GITHUB_TOKEN` dei workflow non può
elencare Secrets e Variables. Il risultato appare anche nel riepilogo del job.

La coerenza di questo documento con i workflow è verificata da `tools/ci-guard` (`pnpm test`): ogni
Secret nella tabella §2 con esattamente i workflow che lo usano, ogni Variable nelle tabelle §3, ogni
environment in §1, nessuna riga obsoleta.
