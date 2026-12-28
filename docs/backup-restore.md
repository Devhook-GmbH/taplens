# Backup e ripristino del database (Supabase → R2)

Runbook di ADR-0057. Workflow: `.github/workflows/backup.yml` · script: `supabase/backup/backup.sh` ·
monitor: `tools/monitoring/src/monitors.ts`.

## 1. Cosa fa, ogni notte

| Ora (UTC) | Cosa |
| --------- | ---- |
| 03:23–04:17 | pg_cron esegue i 4 purge GDPR (migration) |
| 04:47 | job `backup`: dump → **ripristino di prova** su uno stack locale costruito dalle migration del commit (conteggi righe identici al manifest) → cifratura `age` verso la chiave **pubblica** `BACKUP_AGE_RECIPIENT` → upload su R2 (`TOFU_STATE_BUCKET`, prefisso `supabase-backups/<ref>/`, file `taplens-db-<UTC>.tar.age` + `.sha256`) → retention: via i backup oltre 30 giorni, **gli ultimi 7 restano sempre** → heartbeat Pulse |
| 04:47 | job `retention`: i 4 job pg_cron sono attivi e riusciti nelle ultime 26 h, nessuna riga oltre la sua finestra (sola lettura, solo conteggi) → heartbeat Pulse |

Un errore in qualunque passo salta l'heartbeat: dopo 24 h + 2 h di tolleranza Pulse apre l'incidente.

**Contenuto dell'archivio:** `manifest.json` (data, ultima migration, commit, conteggi per tabella),
`roles.sql`, `schema.sql` (forense), `data.sql` = dati degli schemi `public` e `auth`, **esclusi**
sessioni, refresh token, codici monouso, challenge MFA e audit log di auth (minimizzazione: nessuna
credenziale viva nel backup) e le tabelle derivate che le migration seminano e pg_cron ricalcola
(`ops_metric_values`, ADR-0065: escluse anche dal confronto dei conteggi). pg_cron, storage e gli schemi di piattaforma non ci sono: li ricreano le
migration e Supabase. C'è la chiave HMAC `public.update_hash_key` (ADR-0027): senza, i consensi agli
aggiornamenti non sarebbero più verificabili. Per questo il backup è sempre cifrato.

La CI non può decifrare un backup: ha solo la chiave pubblica. La chiave privata sta **solo** nel
password manager aziendale (voce "TapLens · chiave backup database (age)").

## 2. Attivazione (una volta, in quest'ordine)

Prima di accendere: (a) verifica che il bucket `TOFU_STATE_BUCKET` abbia giurisdizione/località UE
(Cloudflare → R2 → bucket → Settings); (b) la privacy policy (§5 Conservazione, 5 lingue) deve dire che
copie cifrate del database sono conservate fino a 30 giorni su Cloudflare R2: testo da far rivedere al
legale (`docs/legal-review.md`).

```sh
# 1. Coppia di chiavi age: la privata nel password manager, poi cancella il file locale.
age-keygen -o taplens-backup.key            # stampa "Public key: age1…"
gh variable set BACKUP_AGE_RECIPIENT --body "age1…"
# 2. Chiave Pulse per i monitor come codice: Developer settings → API key, progetto taplens,
#    scope monitors:read + monitors:write.
gh secret set PULSE_MONITORS_API_KEY        # incolla dp_live_…
gh variable set ENABLE_PULSE_RECONCILE --body true
gh workflow run monitoring.yml --ref main -f mode=apply
#    → crea "edge fn updates" e i due heartbeat (in pausa) e stampa, se serve, il comando per
#      aggiornare PULSE_BACKEND_MONITOR_IDS (eseguilo).
# 3. Ingest URL dei due heartbeat (credenziali): console Pulse → monitor → "Ingest URL".
gh secret set PULSE_BACKUP_HEARTBEAT_URL
gh secret set PULSE_RETENTION_HEARTBEAT_URL
# 4. Accensione + riattivazione degli heartbeat + prima esecuzione.
gh variable set ENABLE_DB_BACKUP --body true
gh workflow run monitoring.yml --ref main -f mode=apply
gh workflow run backup.yml --ref main
```

## 3. Ripristino

Decidi prima **dove** ripristinare:

- **Stesso progetto** (dati corrotti o cancellati, progetto vivo): nessun URL cambia, l'estensione
  pubblicata continua a funzionare. È il caso normale.
- **Progetto nuovo** (progetto perso): cambiano `SUPABASE_PROJECT_REF`, `WXT_SUPABASE_URL`,
  `WXT_API_BASE_URL`, `WXT_SUPABASE_PUBLISHABLE_KEY`, che sono compilati nello zip: serve una nuova release
  dell'estensione e un deploy della landing. Prima chiedi a Supabase il recupero del progetto.

```sh
export AWS_ENDPOINT_URL_S3="https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com" AWS_DEFAULT_REGION=auto \
  AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
# credenziali: il token R2 dello state (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY dal password manager)

# 1. Scegli e scarica (archivio + checksum) in una cartella privata.
aws s3 ls "s3://<bucket>/supabase-backups/<ref>/"
aws s3 cp "s3://<bucket>/supabase-backups/<ref>/taplens-db-<UTC>.tar.age" ./restore/
aws s3 cp "s3://<bucket>/supabase-backups/<ref>/taplens-db-<UTC>.tar.age.sha256" ./restore/
# 2. Verifica checksum + decifra (chiave privata dal password manager in un file 0600, poi cancellalo).
supabase/backup/backup.sh open ./restore/taplens-db-<UTC>.tar.age ./taplens-backup.key ./restore/plain
cat ./restore/plain/manifest.json            # ultima migration e commit del dump

# 3. Ferma le scritture: niente deploy in corso; per un progetto nuovo, non ancora collegato alle app.
# 4. Database di destinazione = SOLO le migration, nessun dato:
#    · progetto nuovo:  supabase link --project-ref <nuovo-ref> && supabase db push --include-all --yes --remote
#    · stesso progetto: svuota le tabelle con dati (in una transazione), poi prosegui:
#        truncate public.bug_reports, public.sideboard_events, public.update_subscription_requests,
#          public.update_confirmation_sends, public.ingest_quota, public.synced_decks,
#          public.synced_guides, public.synced_matches restart identity cascade;
#        delete from auth.users;   -- cascade su identities, MFA, sessioni
#    Le migration devono arrivare almeno a "lastMigration" del manifest (checkout di quel commit o di main).
# 5. Carica i dati: una transazione, la chiave HMAC del backup sostituisce quella appena generata,
#    poi confronta i conteggi con il manifest (errore = nessuna modifica applicata).
supabase/backup/backup.sh restore ./restore/plain "postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres"
# 6. Verifica e riparti.
DB_TARGET=linked supabase/backup/backup.sh retention-check
gh workflow run cd-backend.yml --ref main    # funzioni + secret delle funzioni
rm -rf ./restore ./taplens-backup.key
```

L'URL del pooler (porta 5432, modalità sessione) è in Supabase → Connect, oppure in
`supabase/.temp/pooler-url` dopo `supabase link`. Gli utenti dell'account facoltativo dovranno
rifare l'accesso (le sessioni non sono nel backup, per scelta).

## 4. Prove

- **Ogni notte, automatica:** il job `backup` ripristina il dump su uno stack locale prima di
  cifrarlo; se i conteggi non tornano, il backup non viene caricato e l'heartbeat salta.
- **Ogni 6 mesi, a mano (10 minuti):** scarica l'ultimo backup e aprilo con la chiave del password
  manager (passi 1–2 sopra). È l'unica cosa che la CI non può provare: che la chiave privata esista
  ancora e funzioni. Annota la data in questo file.

| Data | Backup provato | Esito |
| ---- | -------------- | ----- |
| 2026-12-18 | drill locale su `supabase/postgres:17.12.0.006` (dump → age → R2 simulato → restore) | 10/10 righe, chiave HMAC e ruoli admin ripristinati, job pg_cron dalle migration |

## 5. Quando qualcosa si rompe

| Segnale | Causa probabile | Cosa fare |
| ------- | --------------- | --------- |
| Pulse: heartbeat backup mancato | job rosso (dump, ripristino di prova, R2) o `ENABLE_DB_BACKUP` spenta | log del run di `backup.yml`; rilancia con `gh workflow run backup.yml` |
| `row counts after restore differ` | una nuova migration ha dati di seed o trigger che il restore non conosce | dati da conservare: adatta `cmd_restore` (come `update_hash_key`); dati derivati: escludili come `ops_metric_values` (`DERIVED_TABLE`); poi aggiorna questo runbook |
| `permission denied for table …` nel ripristino | uno schema di piattaforma è entrato nel dump | lo dump copre solo `public`,`auth`: se ora usi Storage, aggiungilo con criterio (ADR) |
| Pulse: heartbeat retention mancato, `FAIL job …` | un purge pg_cron disattivato, fallito o non pianificato | `select * from cron.job_run_details order by start_time desc limit 20;` poi correggi con una **nuova** migration |
| `FAIL overdue …` | dati oltre la finestra promessa nella privacy policy | esegui a mano la funzione `public.purge_*` corrispondente; trova perché il job non l'ha fatto |
