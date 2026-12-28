# Privacy by design

| Dato                                | Dove vive                 | Esce dal dispositivo?                                         |
| ----------------------------------- | ------------------------- | ------------------------------------------------------------- |
| Storico partite, mazzi (liste), statistiche, guide di sideboard con note, memoria di sideboard per matchup (ADR-0030) | IndexedDB (estensione)    | No (solo con sync esplicito dell'account facoltativo)        |
| Export PDF (lista + guide di sideboard, ADR-0036) | generato sul dispositivo, scaricato dall'utente | No: nessun upload, writer PDF interno caricato su richiesta |
| Preferenze (overlay, consenso statistiche, lingua) | `chrome.storage.local`  | No                                                            |
| Lingua scelta sul sito              | `localStorage` del browser | No (strettamente necessaria, nessun cookie)                  |
| Carte proprie viste, mazzi rilevati e revisioni (ADR-0019) | IndexedDB (estensione) | No (solo con sync esplicito dell'account facoltativo); mai nella telemetria |
| Lista del proprio mazzo, formato e cambi di sideboard letti dal client di gioco (ADR-0025; la risposta di sideboard anche dai messaggi in uscita del socket principale, solo le posizioni, ADR-0053) | IndexedDB (estensione) | No (solo con sync esplicito dell'account facoltativo); mai nella telemetria; dell'avversario solo le carte pubbliche e quelle che il client gli mostra rivelate (ADR-0028) |
| Catalogo archetipi (dati pubblici)  | asset dell'estensione + `chrome.storage.local` | Nessun dato esce: `GET` al nostro sito al massimo 1 volta al giorno, fuori dai match, senza cookie, identificativi né referrer (ETag) |
| Tutti i propri mazzi salvati su endstep.cc, cartelle comprese (ADR-0026) | IndexedDB (estensione) + indice `decks.endstep-index.v1` | No: letti dalla pagina con i soli cookie del browser (mai header o token), nuovi o cambiati soltanto; restano sul dispositivo |
| Metagame pubblico di endstep.cc (ADR-0026) | `chrome.storage.local` (`metagame.endstep.v1`) | Nessun dato esce: `GET` all'API pubblica di endstep.cc dal background, senza cookie né referrer, max 1 volta l'ora, entro i limiti di frequenza del client |
| Nomi di mazzo scritti dal giocatore per avversari non in elenco (ADR-0045) | `chrome.storage.local` (`archetypes.custom.v1`) | No: il nome resta sul dispositivo; la partita conserva solo un id casuale senza testo (`custom:<formato>:<casuale>`), che segue il sync esplicito dell'account facoltativo; mai nella telemetria (scartato due volte, prima della rete) |
| Numero di versione di un aggiornamento dallo store trattenuto dal browser (ADR-0052) | `chrome.storage.local` (`update.available.v1`) | No: lo fornisce il controllo aggiornamenti del browser stesso (`runtime.onUpdateAvailable`), nessuna richiesta nostra; cancellato all'installazione dell'aggiornamento |
| Partita in corso della scheda che gioca: stessi dati dello storico, finché il match non è salvato (ADR-0060) | `chrome.storage.local` (`tracking.drafts.v1`) | No: mai in sync, backup, diagnostica o telemetria; cancellata a match salvato, chiusa come "uscito" se nessuna scheda la riprende entro 30 min |
| Se la partita era contro un bot del client (solo il flag `isBot` dei partecipanti, mai chi sono, ADR-0060) | IndexedDB (estensione) | No (solo con sync esplicito dell'account facoltativo); la partita resta nello storico ma non conta nelle statistiche né nella telemetria |
| Quali delle proprie carte sono terre, imparato in partita dai tipi che il client mostra al giocatore delle sue carte (ADR-0062) | `chrome.storage.local` (`cards.land-types.v1`) | No: solo nomi di carte proprie e un sì/no, al massimo 3000; mai in sync, backup, diagnostica o telemetria |
| Id di endstep.cc delle partite (match e riga di storico), per non registrare né importare due volte la stessa partita (ADR-0063) | IndexedDB (estensione) | No: mai in sync, telemetria, diagnostica; resta nei backup |
| Chiave dell'avversario: HMAC-SHA-256 del suo nome utente con una chiave casuale del dispositivo (`privacy.opponent-key.v1`, solo nel background); il nome in chiaro non è mai salvato (ADR-0063) | IndexedDB (estensione) + `chrome.storage.local` (la chiave) | No: mai in sync, telemetria, diagnostica né backup |
| Il proprio rating, posizione e stato provvisorio all'inizio di ogni match classificato, letti da endstep.cc con la sessione del giocatore (ADR-0063) | IndexedDB (estensione) | No: mai in sync, telemetria, diagnostica; resta nei backup |
| Partite importate dallo storico di endstep.cc, solo su richiesta (data, formato, classificata, punteggio, esito, mazzo, avversario come chiave), e lapidi delle partite cancellate per non reimportarle (ADR-0063) | IndexedDB (estensione) + `chrome.storage.local` (`history.deleted.v1`) | No: le partite seguono le regole sopra; le lapidi restano sul dispositivo |
| Telemetria sidate                   | inviata all'Edge Function | Sì, anonima, solo con opt-in esplicito; cancellata 12 mesi dopo la settimana ISO — schema `SideboardTelemetryEventSchema` |
| Snapshot diagnostico / bug report   | generato su richiesta     | Solo se l'utente lo invia (dopo averlo visto); allow-list + redazione su dispositivo e server; nessun id utente né IP; cancellato 12 mesi dopo la chiusura. L'utente riceve un riferimento casuale (UUID del report); gli admin ricevono un'e-mail con il solo riferimento, mai il contenuto (ADR-0044) |
| Log tecnici delle Edge Functions (Supabase) | Supabase (log della piattaforma) | IP e user agent di ogni richiesta all'ingest, conservati da Supabase al massimo 7 giorni (1 sul piano Free); mai copiati nel nostro database né collegati ai dati inviati; dichiarati nella privacy policy (ADR-0044) |
| Contatori della quota dell'ingest (ADR-0044) | Supabase (`ingest_quota`) | Solo conteggi per tabella e ora, nessun identificativo; cancellati dopo 2 giorni |
| Snapshot delle metriche aggregate (ADR-0065) | Supabase (`ops_metric_values`), letto da uno scraper autorizzato | Solo conteggi e timestamp (account, elementi sincronizzati, partite di telemetria, bug report aperti, job pianificati), nessun identificativo; la tabella contiene solo l'ultimo calcolo, rifatto ogni 5 minuti |
| Email (account facoltativo / newsletter) | Supabase Auth / Resend    | Sì, con base giuridica contratto/consenso                     |
| Iscrizione alle e-mail di aggiornamento (ADR-0027) | Resend (contatto nel segment) + Supabase (registro pseudonimo) | Sì, solo con double opt-in: l'indirizzo entra in Resend dopo la conferma; in Supabase solo un HMAC con chiave e le date (mai l'indirizzo né l'IP); richieste non confermate cancellate dopo 30 giorni |

Garanzie tecniche: schemi `strictObject` (chiavi extra rifiutate), test che verificano il rifiuto di
campi identificativi, `redactText` su ogni testo libero, nessun IP salvato nel database dall'ingest (solo nei log della piattaforma, sopra), RLS su
ogni tabella, regione EU, sito senza cookie né richieste a terze parti (font self-hosted).

**Dashboard admin (ADR-0007).** Gli amministratori vedono solo aggregati (conteggi di account,
piani, partite, archetipi, carte) e i bug report sanificati. Nessuna email di utenti, nessun dato
delle partite sincronizzate e nessuna riga di telemetria esce dal database verso la dashboard.
Gli utenti free restano anonimi: non esiste un identificativo con cui contarli.

**Metriche aggregate (ADR-0065).** L'Edge Function `metrics` (spenta di default, protetta da un bearer
token dedicato) espone a uno scraper esterno gli stessi tipi di aggregati della dashboard admin: conteggi e
timestamp precalcolati, mai righe, identificativi, email, IP o contenuti. Le famiglie, le label e i loro
valori ammessi sono fissati nel codice (`packages/shared/src/metrics/catalogue.ts`).
