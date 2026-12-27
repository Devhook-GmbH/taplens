# ADR-0065 — Endpoint metriche in sola lettura per uno scraper esterno

**Stato:** accettata · 2026-12-27. Estende ADR-0007 (dashboard admin: stessi aggregati) e ADR-0057 (osservabilità
come codice).

**Contesto.** L'uptime di sito ed Edge Functions è già sorvegliato da monitor esterni dichiarati come codice
(ADR-0057), ma non esiste un modo per seguire nel tempo gli indicatori del backend (account, uso della
sincronizzazione, telemetria, bug report aperti, job pianificati) insieme alle altre metriche operative del
maintainer. La dashboard admin mostra gli stessi numeri solo a richiesta e senza storico. Lo scraper del maintainer
compatibile con Prometheus **legge** (pull) e non può ricevere connessioni: serve un endpoint HTTPS raggiungibile
da Internet, ma chiuso a chiunque non abbia la credenziale.

**Decisione.**
1. Nuova Edge Function `metrics`, solo `GET`, formato testuale Prometheus 0.0.4. **Spenta di default**
   (`ENABLE_METRICS_ENDPOINT`): spenta risponde 404 a tutto, come una funzione inesistente.
2. Autenticazione con un **bearer token dedicato** (`METRICS_BEARER_TOKEN`, ≥ 32 caratteri), confrontato in tempo
   costante; mai la service role key né la anon key. `verify_jwt = false` perché il chiamante è un server, non un utente
   di Supabase Auth. Token e flag arrivano solo da GitHub Secrets/Variables tramite `cd-backend.yml`
   (`supabase secrets set`), come il resto della configurazione delle funzioni.
3. **Snapshot precalcolato**: `refresh_ops_metrics()` (pg_cron, ogni 5 minuti) riscrive `ops_metric_values` in una
   transazione; la funzione legge solo quella tabella. Lo scrape costa una lettura, a prescindere dalla frequenza.
   La tabella ha RLS senza policy: anon e authenticated non la vedono.
4. **Catalogo chiuso nel codice** (`packages/shared/src/metrics/catalogue.ts`): famiglie, tipo, label ammesse e i
   loro valori (liste chiuse per finestre, indicatori e unità; schema dei nomi dei job pg_cron). Il
   renderer scarta tutto il resto, quindi né un errore nel database né una riga inattesa possono esporre una
   dimensione nuova o rompere il formato.
5. Nomi delle serie coerenti con un contratto comune a più progetti (`business_users`, `business_users_active`,
   `business_value{name,unit}`, `job_last_success_timestamp_seconds`, `business_last_refresh_timestamp_seconds`),
   così lo scraper usa le stesse dashboard per tutti.
6. **Verifica in CI**: test unitari di renderer e handler, `deno check`, e `promtool check metrics` (immagine
   ufficiale fissata per digest) su uno snapshot di prova che copre ogni famiglia.

**Alternative scartate.**
- *Push verso lo scraper* (remote write): lo scraper non accetta connessioni in ingresso.
- *Lettura diretta del database* con un utente in sola lettura: aprirebbe Postgres a una rete esterna ed esporrebbe
  più dati del necessario.
- *Metriche di Supabase* (endpoint della piattaforma): richiedono la service role key, troppo potente per uno
  scraper, e non contengono gli indicatori di prodotto.
- *Calcolo al momento della richiesta*: ogni scrape interrogherebbe le tabelle del prodotto.

**Privacy.** Solo aggregati (conteggi, timestamp), con le stesse definizioni della dashboard admin dove esistono;
nessun identificativo, email, IP, nome utente, contenuto di partite o report esce dal database. Aggiornato
`docs/privacy-by-design.md`.

**Conseguenze.** Un job pg_cron in più (288 esecuzioni al giorno; la funzione cancella la propria cronologia oltre i
7 giorni). La tabella è derivata: il backup notturno (ADR-0057) la esclude dal dump e dal confronto dei
conteggi, perché la migration la semina e pg_cron la ricalcola dopo un ripristino. Nessuna metrica di richieste/errori/latenza delle funzioni e nessun esito dei backup per ora: il primo
richiederebbe la Management API, il secondo è coperto dall'heartbeat di `backup.yml`. Documentazione operativa:
`docs/metrics-endpoint.md`.
