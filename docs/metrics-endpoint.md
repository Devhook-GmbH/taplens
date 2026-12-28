# Endpoint metriche in sola lettura (`metrics`)

Decisione: [ADR-0065](adr/0065-endpoint-metriche-sola-lettura.md). Configurazione: [setup-secrets.md](setup-secrets.md)
(`ENABLE_METRICS_ENDPOINT`, `METRICS_BEARER_TOKEN`).

L'Edge Function `metrics` espone, nel formato testuale di Prometheus (0.0.4), un piccolo insieme di **aggregati** del
backend per uno scraper esterno compatibile con Prometheus, autorizzato dal maintainer. È **spenta di default**.

## Come funziona

1. `public.refresh_ops_metrics()` ricalcola ogni 5 minuti (pg_cron, job `refresh-ops-metrics`) la tabella
   `public.ops_metric_values`: una riga per serie, sostituite tutte in una transazione.
2. La funzione legge quella tabella con la service role e la rende con `renderExposition`
   (`packages/shared/src/metrics`). Una richiesta non lancia mai query pesanti sulle tabelle del prodotto.
3. Solo le famiglie, le label e i valori di label del catalogo (`packages/shared/src/metrics/catalogue.ts`) arrivano
   nella risposta: righe con metriche sconosciute, label inattese, valori di label fuori dalle liste ammesse o valori
   non numerici vengono scartate.

## Risposte

| Situazione | Risposta |
| --- | --- |
| `ENABLE_METRICS_ENDPOINT` non è `true` | `404`, corpo vuoto, per qualsiasi richiesta |
| metodo diverso da `GET` | `405`, `Allow: GET` |
| accesa ma senza un token di almeno 32 caratteri | `503` (errore di configurazione, nel log solo il codice) |
| header `Authorization: Bearer <token>` assente o errato | `401`, `WWW-Authenticate: Bearer`, corpo vuoto |
| lettura dello snapshot non riuscita | `503` |
| tutto in ordine | `200`, `Content-Type: text/plain; version=0.0.4; charset=utf-8`, `Cache-Control: no-store` |

Il token è confrontato in tempo costante (hash SHA-256 di entrambi i lati). La funzione non registra mai header, token o corpi.

## Serie esposte

| Metrica | Label | Significato |
| --- | --- | --- |
| `business_users` | - | account esistenti (non cancellati) |
| `business_users_active` | `window` = `1d`, `7d`, `30d` | account che hanno sincronizzato partite, mazzi o guide nella finestra |
| `business_value` | `name`, `unit` | indicatori di prodotto, elencati sotto |
| `job_last_success_timestamp_seconds` | `job` | fine dell'ultima esecuzione riuscita di ogni job pg_cron (secondi Unix) |
| `business_last_refresh_timestamp_seconds` | - | quando è stato calcolato lo snapshot (secondi Unix) |

Valori di `business_value` (tutti con `unit="count"`):

| `name` | Significato |
| --- | --- |
| `accounts_signed_in_7d`, `accounts_signed_in_30d` | account con un accesso negli ultimi 7 / 30 giorni (stessa definizione della dashboard admin) |
| `accounts_created_1d`, `accounts_created_7d` | account creati nelle ultime 24 ore / 7 giorni |
| `synced_matches`, `synced_decks`, `synced_guides` | elementi sincronizzati (mazzi e guide non cancellati) |
| `telemetry_games`, `telemetry_games_current_week` | partite di telemetria anonima, in totale e nella settimana ISO corrente |
| `bug_reports_open` | bug report aperti |
| `update_subscriptions_confirmed` | iscrizioni alle e-mail di aggiornamento confermate (double opt-in) |
| `ingest_quota_sideboard_events_current_hour`, `ingest_quota_bug_reports_current_hour` | unità consumate della quota oraria dell'ingest (ADR-0044) |

Non esposte: metriche di richieste, errori e latenze delle Edge Functions (richiederebbero la Management API di Supabase,
cioè un'altra credenziale) e l'esito dei backup notturni (già sorvegliato dall'heartbeat del workflow `backup.yml`).

## Privacy

Solo conteggi e timestamp: nessun identificativo, email, IP, nome utente, contenuto di partite o di report. Le label hanno
valori fissi (liste chiuse per `window`, `name` e `unit`) o nomi di job pg_cron (minuscole, cifre e trattini, al massimo
63 caratteri); il catalogo nel codice scarta qualsiasi altro valore, quindi il database non può aggiungere dimensioni
nuove. Un nuovo indicatore va aggiunto insieme in SQL, in `BUSINESS_VALUE_NAMES` e in questa pagina (un test li confronta). Vedi
[privacy-by-design.md](privacy-by-design.md).

## Accendere, ruotare, spegnere

- **Accendere**: impostare il secret `METRICS_BEARER_TOKEN` (`openssl rand -hex 32`) e la variable
  `ENABLE_METRICS_ENDPOINT=true`, poi rilanciare il deploy backend. Consegnare il token allo scraper fuori banda.
- **Ruotare**: nuovo valore del secret, deploy backend, poi aggiornare lo scraper (nell'intervallo lo scraper riceve 401).
- **Spegnere**: togliere `ENABLE_METRICS_ENDPOINT` (o impostarla diversa da `true`) e rilanciare il deploy: la funzione
  risponde 404. Lo snapshot continua a essere calcolato, senza uscire dal database.

## Verifiche

- CI (`ci.yml` › backend): `deno check` della funzione e `promtool check metrics` su uno snapshot di prova
  (`scripts/metrics-exposition-fixture.ts`); test unitari in `packages/shared/src/metrics/*.test.ts`.
- Dopo l'accensione: senza token `401`; con il token `200` e la serie `business_last_refresh_timestamp_seconds` più
  recente di 10 minuti.
