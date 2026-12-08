# ADR-0007 — Dashboard amministratore e inbox dei bug report

**Stato:** accettata · 2026-12-08

**Decisione.** Pagina `/admin` nella landing (`apps/web`, island React `client:only`), senza dati
nell'HTML statico. L'accesso richiede **due condizioni indipendenti**:

1. Edge Function `admin-api` (`verify_jwt = true`): JWT Supabase Auth verificato + email confermata
   presente nel secret `ADMIN_EMAILS`;
2. database: `app_metadata.role = 'admin'` (scrivibile solo con la service role), verificato dalle
   policy RLS su `bug_reports` e dal controllo in `admin_overview()`. La funzione interroga con il
   JWT dell'utente, mai con la service role, quindi anche il livello 2 si applica sempre.

La dashboard riceve **solo aggregati** (`admin_overview()`): nessuna email, nessun payload di
partite sincronizzate, nessuna riga di telemetria. I bug report arrivano dall'estensione tramite
`bug-report-ingest` (schema `BugReportSubmissionSchema` + `redactText` su dispositivo e server);
l'admin può modificare solo lo `status`, i metadati di risoluzione li scrive un trigger.

Il client web usa le API REST di Supabase Auth via `fetch` (niente `@supabase/supabase-js` nel
bundle pubblico); sessione in `sessionStorage`, nessun cookie. `/admin` ha una CSP propria che
differisce da quella del sito solo per `connect-src` (origine Supabase), generata in build.

**Conseguenze.** Gli “utenti attivi” sono gli account registrati: gli utenti free sono anonimi per
design e non vengono contati. Revoca immediata togliendo l'email da `ADMIN_EMAILS`. Retention dei
report risolti: 12 mesi (job `pg_cron`), come da informativa. Prossimi passi consigliati: MFA (aal2)
obbligatoria per il ruolo admin e rate limiting sulle funzioni di ingest.
