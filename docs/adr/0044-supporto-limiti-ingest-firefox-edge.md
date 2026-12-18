# ADR-0044 — Pagina di supporto, quota dell'ingest, origini Firefox, store uno alla volta

**Stato:** accettata · 2026-12-17 (implementata: `supabase/functions/{_shared/http.ts,bug-report-ingest,telemetry-ingest}`,
`supabase/migrations/20261217000000_ingest_quota.sql`, `apps/web/src/components/SupportPage.astro`,
`apps/web/src/lib/campaign.ts`, `apps/extension/src/lib/site-links.ts`, `.github/workflows/release.yml`)

**Contesto.** L'audit di produzione e cross-browser del 2026-12-17 ha trovato:
- "Copia e apri il modulo" apriva `WXT_BUG_REPORT_URL`, impostata sull'URL della Edge Function: il
  browser mostrava `{"error":"method_not_allowed"}`. Il valore è compilato nello zip (0.3.0 pubblicata,
  0.4.0 in revisione) e `/support` non esisteva.
- La privacy policy diceva che l'IP "non viene registrato", ma Supabase registra nei log delle Edge
  Functions i metadati di ogni richiesta, IP compreso (1 giorno sul piano Free, 7 su Pro).
- `config.toml` dichiarava un "rate limiting" che non esiste: l'ingest anonimo non salva IP, quindi
  non c'è un limite per client.
- Firefox dà a ogni installazione un'origine `moz-extension://<uuid>` casuale: l'allow-list esatta
  rifiutava ogni preflight (telemetria e bug report di Firefox sarebbero tutti falliti), e lo snapshot
  diagnostico classificava Firefox come `other`.
- Il manifest Firefox aveva `gecko_android`: AMO avrebbe elencato TapLens come compatibile con
  Firefox per Android, mai provato.
- I CTA verso il Chrome Web Store non dicevano da quale punto della landing arrivano le installazioni.

**Decisione.**
1. **Supporto.** Nuova pagina statica `/support` nelle 5 lingue (passi per segnalare dall'estensione,
   ripiego via e-mail con lo snapshot copiato, nessuno script né modulo). Il popup apre
   `WXT_SITE_URL` + `/support` nella sua lingua: il link è derivato, `WXT_BUG_REPORT_URL` è eliminata.
   Per le build già distribuite, `bug-report-ingest` risponde a GET/HEAD con un 303 verso
   `SITE_URL/support` (segreto della funzione, da `vars.PUBLIC_SITE_URL`).
2. **Riferimento.** L'ingest restituisce l'`id` (UUID casuale) del report; il popup lo mostra come
   riferimento da citare nelle e-mail. Identifica il report, non la persona.
3. **Avviso agli admin.** Dopo l'inserimento, un'e-mail Resend agli indirizzi di `ADMIN_EMAILS` con
   solo il riferimento e il link a `/admin`: mai snapshot, descrizione o dati sul mittente.
   Best effort (un errore non fa fallire la richiesta), idempotente per report.
4. **Quota dell'ingest.** Trigger `AFTER INSERT … FOR EACH STATEMENT` su `sideboard_events` (3 000
   righe/ora) e `bug_reports` (30/ora): contatori globali per ora in `ingest_quota`, senza alcun
   identificativo; oltre il tetto l'intera istruzione fallisce con `PT429` e la funzione risponde 429.
   Vincoli `NOT VALID` sulla forma e dimensione di `side_in`/`side_out`/`format`. Contatori cancellati
   dopo 2 giorni (pg_cron).
5. **Firefox.** La voce `moz-extension://*` in `TELEMETRY_ALLOWED_ORIGINS` accetta solo origini
   `moz-extension://<uuid>` ben formate; senza quella voce Firefox resta rifiutato. Lo snapshot ha
   `browser: 'firefox'`. Il manifest non dichiara più `gecko_android` e `publish-firefox` imposta
   `FIREFOX_COMPATIBILITY=firefox`.
6. **Attribuzione.** I tre CTA portano `utm_source` (host del sito), `utm_medium=landing`,
   `utm_campaign` (posizione: header, hero, pricing-free) e `utm_content` (lingua), scritti nell'HTML
   statico: nessuno script, cookie o richiesta a terzi, nessun dato del visitatore.
7. **Store.** Job `publish-edge` (Edge Add-ons API v1.1, stesso zip Chromium) spento finché
   `ENABLE_EDGE_SUBMIT` non vale `true`, nell'environment `edge-add-ons`. `workflow_dispatch` accetta
   `only=chrome|firefox|edge`: riprova un solo store con gli zip già allegati alla release, verificati
   con `SHA256SUMS`, senza ricostruire.

**Conseguenze.**
- La quota è globale: un abuso può esaurirla per un'ora e far perdere statistiche anonime o
  respingere bug report legittimi (che hanno il ripiego via e-mail). È il prezzo di non salvare IP.
  Cambiare un tetto richiede una nuova migrazione.
- Il controllo dell'origine resta un filtro CORS, non un'autenticazione; i limiti veri sono schema,
  dimensioni e quota.
- La retention dei log di Supabase dipende dal piano: la policy dice "entro 7 giorni", da rivedere se
  il progetto passa a un piano con retention più lunga.
- Edge Add-ons assegna un ID di estensione diverso da quello del Chrome Web Store: va aggiunto a
  `TELEMETRY_ALLOWED_ORIGINS` dopo la prima pubblicazione.
