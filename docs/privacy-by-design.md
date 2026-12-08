# Privacy by design

| Dato                                | Dove vive                 | Esce dal dispositivo?                                         |
| ----------------------------------- | ------------------------- | ------------------------------------------------------------- |
| Storico partite, mazzi, statistiche | IndexedDB (estensione)    | No (solo con sync Pro esplicito)                              |
| Preferenze (overlay, opt-out)       | `chrome.storage.local`    | No                                                            |
| Telemetria sidate                   | inviata all'Edge Function | Sì, anonima, opt-out — schema `SideboardTelemetryEventSchema` |
| Snapshot diagnostico                | generato su richiesta     | Solo se l'utente lo copia/invia; allow-list + redazione       |
| Email (Pro / newsletter)            | Supabase Auth / Resend    | Sì, con base giuridica contratto/consenso                     |

Garanzie tecniche: schemi `strictObject` (chiavi extra rifiutate), test che verificano il rifiuto di
campi identificativi, `redactText` su ogni testo libero, nessun IP registrato dall'ingest, RLS su
ogni tabella, regione EU, sito senza cookie né richieste a terze parti (font self-hosted).
