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
| `production`       | `cd-web.yml`, `cd-backend.yml`, `release.yml` (email) | branch `main` soltanto                  |
| `chrome-web-store` | `release.yml` (pubblicazione)                         | branch `main` + 1 reviewer obbligatorio |
| `infrastructure`   | `infra.yml` (apply)                                   | branch `main` + 1 reviewer obbligatorio |

Code owners: crea il team **`taplens-maintainers`** nell'organizzazione `Devhook-GmbH` con accesso
*write* al repository (`.github/CODEOWNERS` lo referenzia; un `@Devhook-GmbH` senza team non è valido).
Verifica con `gh api repos/<owner>/<repo>/codeowners/errors`.

Protezione di `main` (ruleset **`main — trunk protection`**, attivo): niente cancellazione, niente
force push, storia lineare. Lo status check obbligatorio **`CI passed`** e la PR obbligatoria si
aggiungono allo stesso ruleset quando tutto il lavoro passa da PR: con push diretti su `main` un check
obbligatorio rifiuterebbe ogni push (il commit non ha ancora check verdi).

Impostazioni di sicurezza del repository (Settings → Code security, attive): alert e security update
di Dependabot, secret scanning con push protection, validity checks e pattern non-provider; in
Settings → Actions, **pinning SHA obbligatorio** per tutte le action.

## 2. Secrets (Settings → Secrets and variables → Actions → Secrets)

Definiscili a livello di **repository** (servono anche ai job di plan/CI che non usano environment).

| Nome                              | Usato in                        | Come ottenerlo / formato                                                                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`            | `cd-web.yml`, `infra.yml`       | Cloudflare → My Profile → API Tokens → Custom token. Permessi: _Account · Cloudflare Pages · Edit_; _Zone · Zone · Read_, _Zone · DNS · Edit_, _Zone · Zone Settings · Edit_, _Zone · Single Redirect · Edit_ (o _Zone Rulesets · Edit_) limitati alla zona `taplens.it`. |
| `TOFU_STATE_R2_ACCESS_KEY_ID`     | `infra.yml`                     | Cloudflare → R2 → Manage API tokens → token _Object Read & Write_ limitato al bucket dello state.                                                                                                                                                                         |
| `TOFU_STATE_R2_SECRET_ACCESS_KEY` | `infra.yml`                     | Come sopra (secret key del token R2).                                                                                                                                                                                                                                     |
| `TOFU_STATE_PASSPHRASE`           | `infra.yml`                     | Passphrase ≥ 16 caratteri (consigliati 32+ casuali) per la cifratura client-side di state e plan. **Salvala anche nel password manager aziendale**: se la perdi, lo state non è più leggibile.                                                                            |
| `SUPABASE_ACCESS_TOKEN`           | `infra.yml`, `cd-backend.yml`   | supabase.com → Account → Access Tokens.                                                                                                                                                                                                                                   |
| `SUPABASE_DB_PASSWORD`            | `infra.yml`, `cd-backend.yml`   | Password Postgres del progetto (generala casuale, 32+ caratteri).                                                                                                                                                                                                         |
| `ADMIN_EMAILS`                    | `cd-backend.yml`                | Email degli amministratori della dashboard `/admin`, separate da virgola (es. `ops@…,cto@…`). È un dato personale, per questo è un Secret. Lista vuota = nessun amministratore (fail closed). Vedi §5 punto 7.                                                     |
| `RESEND_API_KEY`                  | `release.yml` (email changelog) | resend.com → API Keys → _Full access_ (necessario per i Broadcast). Formato `re_…`.                                                                                                                                                                                       |
| `CONFIG_AUDIT_TOKEN`              | `config-audit.yml`              | Fine-grained PAT (o token di una GitHub App) limitato a **questo** repository, permessi **solo lettura**: _Secrets_, _Variables_, _Environments_, _Metadata_. Serve allo smoke test della configurazione (§8) per leggere i **nomi** di Secrets/Variables: l'API non restituisce mai i valori dei Secrets. Scadenza consigliata ≤ 1 anno, con promemoria di rinnovo. |

Nessun segreto serve per il Chrome Web Store: la pubblicazione usa **Workload Identity Federation**
(token OIDC di GitHub scambiato con un token Google valido 15 minuti). Vedi §4.

## 3. Variables (Settings → Secrets and variables → Actions → Variables)

Tutte a livello di **repository**.

### Landing page (`apps/web`) — pubbliche, finiscono nell'HTML

| Nome                           | Esempio / formato                                      | Note                     |
| ------------------------------ | ------------------------------------------------------ | ------------------------ |
| `PUBLIC_SITE_URL`              | `https://taplens.it`                                   | https, senza `/` finale  |
| `PUBLIC_CHROME_WEB_STORE_URL`  | `https://chromewebstore.google.com/detail/<slug>/<id>` | link dei CTA             |
| `PUBLIC_COMPANY_LEGAL_NAME`    | `Devhook S.r.l.`                                       | footer, privacy, JSON-LD |
| `PUBLIC_COMPANY_VAT_ID`        | `IT` + 11 cifre                                        | validato da regex        |
| `PUBLIC_COMPANY_ADDRESS`       | `Via …, CAP Città (PR), Italia`                        | sede legale              |
| `PUBLIC_COMPANY_REA`           | `XX-123456`                                            | opzionale                |
| `PUBLIC_COMPANY_SHARE_CAPITAL` | `€ 10.000 i.v.`                                        | opzionale                |
| `PUBLIC_COMPANY_URL`           | `https://<sito Devhook>`                               | link "Un prodotto di …"  |
| `PUBLIC_CONTACT_EMAIL`         | `hello@…`                                              | contatti                 |
| `PUBLIC_PRIVACY_EMAIL`         | `privacy@…`                                            | richieste GDPR           |

### Estensione (`apps/extension`) — pubbliche, compilate nello zip

| Nome                           | Esempio / formato                                 | Note                                                            |
| ------------------------------ | ------------------------------------------------- | --------------------------------------------------------------- |
| `WXT_SITE_URL`                 | `https://taplens.it`                              | link "Sito web" nel popup                                       |
| `WXT_API_BASE_URL`             | `https://<ref>.supabase.co/functions/v1`          | Edge Functions                                                  |
| `WXT_SUPABASE_URL`             | `https://<ref>.supabase.co`                       |                                                                 |
| `WXT_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…`                                | chiave **pubblicabile** (protetta da RLS). Mai la service-role. La build rifiuta chiavi `sb_secret_…`/service-role. |
| `WXT_BUG_REPORT_URL`           | `https://taplens.it/support` o URL del form issue | aperto da "Segnala bug"                                         |
| `WXT_FIREFOX_ADDON_ID`         | `taplens@<tuo-dominio>` oppure `{uuid}`           | ID add-on Firefox (AMO). Richiesto in CI: il linter Mozilla lo esige per MV3. Scegline uno stabile: non va più cambiato dopo la prima pubblicazione. |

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

### Backend (`supabase/`)

| Nome                        | Esempio / formato                          | Note                                                    |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------- |
| `SUPABASE_PROJECT_REF`      | `abcdefghijklmnop`                         | output `supabase_project_ref` di OpenTofu               |
| `ENABLE_BACKEND_DEPLOY`     | `true`                                     | finché non è `true` il workflow backend non parte       |
| `TELEMETRY_ALLOWED_ORIGINS` | `chrome-extension://<CHROME_EXTENSION_ID>` | CORS della funzione di telemetria (separati da virgola) |

### Runner (tutti i workflow)

| Nome           | Esempio / formato                                           | Note                                                                                                                           |
| -------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `RUNNER_LABEL` | `["self-hosted","linux","x64"]` oppure `"ubuntu-latest"` | opzionale, **JSON**; default `["self-hosted","linux","x64"]`. Le PR da fork usano sempre GitHub-hosted. Vedi `docs/self-hosted-runners.md` |

### Chrome Web Store (`release.yml`)

| Nome                             | Esempio / formato                                                               | Note                                                      |
| -------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `CHROME_EXTENSION_ID`            | 32 lettere a–p                                                                  | dal Developer Dashboard dopo il primo upload              |
| `CHROME_PUBLISHER_ID`            | UUID publisher                                                                  | Developer Dashboard → Account                             |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/<num>/locations/global/workloadIdentityPools/github/providers/github` | §4                                                        |
| `GCP_CWS_SERVICE_ACCOUNT`        | `cws-publisher@<project>.iam.gserviceaccount.com`                               | §4                                                        |
| `CHROME_PUBLISH_TYPE`            | `DEFAULT_PUBLISH` o `STAGED_PUBLISH`                                            | opzionale; `STAGED_PUBLISH` = pubblichi tu dopo la review |

### Email changelog (Resend)

| Nome                    | Esempio / formato              | Note                                                   |
| ----------------------- | ------------------------------ | ------------------------------------------------------ |
| `RESEND_SEGMENT_ID`     | ID del segment iscritti        | resend.com → Audience → Segments                       |
| `RESEND_FROM`           | `TapLens <updates@taplens.it>` | dominio verificato su Resend                           |
| `RELEASE_EMAIL_DRY_RUN` | `true` / `false`               | opzionale; `true` per provare la release senza inviare |

## 4. Chrome Web Store senza chiavi (Workload Identity Federation)

1. **Primo upload manuale** dello zip dal [Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   (il Web Store richiede che l'item esista): annota `CHROME_EXTENSION_ID` e `CHROME_PUBLISHER_ID`.
2. In Google Cloud: abilita la _Chrome Web Store API_, crea il service account `cws-publisher`.
3. Crea il Workload Identity Pool `github` con provider OIDC `https://token.actions.githubusercontent.com`,
   condizione di attributo limitata al repository (`assertion.repository == '<owner>/<repo>'`) e al ref
   `refs/heads/main`.
4. Concedi al principal del repository il ruolo `roles/iam.serviceAccountTokenCreator` sul service account.
5. Nel Developer Dashboard → Account, aggiungi l'email del service account tra gli utenti API.
6. Imposta `GCP_WORKLOAD_IDENTITY_PROVIDER` e `GCP_CWS_SERVICE_ACCOUNT`.

## 5. Bootstrap una tantum (ordine)

1. Zona `taplens.it` attiva su Cloudflare (nameserver delegati).
2. Bucket R2 per lo state: `npx wrangler r2 bucket create <TOFU_STATE_BUCKET>` + token R2 dedicato.
3. Inserisci tutti i Secrets e le Variables sopra.
4. Esegui `Infra · OpenTofu` (workflow_dispatch) → approva l'apply nell'environment `infrastructure`.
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
