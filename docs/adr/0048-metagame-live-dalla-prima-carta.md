# ADR-0048 — Metagame live: stima dalla prima carta, catalogo aggiornato in partita, tutti i comandanti

**Stato:** accettata · 2026-12-17 (implementata: `packages/shared/src/metagame/{endstep-metagame,classifier,catalogue}.ts`,
`packages/shared/src/endstep/contract.ts`, `apps/extension/src/lib/metagame/endstep-metagame-sync.ts`,
`apps/extension/src/entrypoints/{background.ts,endstep.content/OverlayApp.tsx}`). Estende ADR-0019, ADR-0026, ADR-0046.

**Contesto.** Segnalazione da una partita Pauper reale (G2, tra i game): l'avversario aveva mostrato
Forest ×3, Land Grant, Generous Ent, Wall of Roots, Saruli Caretaker, Gatecreeper Vine e Quirion
Ranger; l'overlay è rimasto vuoto fino all'ultima carta e poi ha detto "Stompy 63 %". Il mazzo era
Spy Combo. Riprodotto al 100 % (stessa percentuale) sul catalogo curato incluso nell'estensione.

- **Causa 1: la pagina giocava sul catalogo curato.** I 13 archetipi Pauper curati non hanno Spy e,
  di quelle carte, contengono solo Quirion Ranger (in Stompy): otto carte senza evidenza, poi l'unico
  archetipo che ne elenca una. Il metagame live di endstep.cc (ADR-0026, finestra degli ultimi 30
  giorni, `provenance.window.preset = 30d`) ha Spy Combo al 5,8 % con tutte e sette le carte al
  93–100 %: con quella lista la stima è Spy Combo dalla terza carta (Land Grant) e al 100 % dalla
  sesta. La sincronizzazione live funziona (provata dal vivo: Pauper e Premodern alla prima
  esecuzione, gli altri formati alle successive), ma il content script chiedeva il catalogo **una
  sola volta al caricamento della pagina**: una pagina aperta prima che la sincronizzazione finisse
  restava sul catalogo curato per tutta la sessione (endstep.cc è una SPA, la pagina vive per ore).
- **Causa 2: le terre base non contavano mai.** La prima carta è quasi sempre una terra base, esclusa
  da firme e classificatore: nessuna stima finché non compariva una carta non base presente in una firma.
- **Copertura misurata il 2026-12-17** (quota degli ultimi 30 giorni su endstep.cc coperta per nome):
  catalogo curato Pauper 17 %, Premodern 33 %, Modern 30 %, Legacy 16 %, Vintage 15 %, Duel Commander
  0 % (i suoi 7 comandanti sono di Commander multiplayer). Primi 40 archetipi live: 86–92 % nei
  formati da 60 carte, 62 % in Duel Commander (477 mazzi, tutti con il comandante in `keyCards`).
  Standard e Pioneer non hanno dati su endstep.cc; Brawl, Historic, Timeless, Alchemy e Penny non vi
  si giocano: restano sul catalogo curato.

**Decisione.**
1. **Catalogo aggiornato in partita.** L'overlay richiede il catalogo al background (messaggio
   locale) a ogni game, a ogni passaggio tra i game e a ogni match, non solo al caricamento. La stessa
   richiesta avvia la lettura del metagame live dal background, con il limite di sempre (al massimo
   una volta l'ora, solo formati cambiati, formati del giocatore prima): il risultato arriva al game
   successivo. Il controllo giornaliero del nostro sito resta escluso dalla pagina di gioco.
2. **Terre base come evidenza debole.** Le firme live includono le terre base giocate (tasso ≥ 20 %)
   con peso pari al 25 % del tasso di gioco, in coda alle 30 carte non base (mai al loro posto, e non
   contano per la soglia minima di firma). Il classificatore conta una terra base solo dove una firma
   la elenca: le firme curate non ne hanno, quindi nulla cambia per i formati curati. Effetto: con il
   formato noto, la prima Forest dà già una stima prudente (Pauper: Spy Combo 17 %), Island + Swamp
   indicano il mazzo Dimir, una carta vera pesa sempre più di una terra.
3. **Duel Commander: tutti i comandanti.** Nei formati Commander si leggono tutte le pagine
   dell'elenco (50 mazzi a richiesta, massimo 500 mazzi); le liste carte solo per i primi 40, gli altri
   entrano con il solo comandante (o coppia) a peso 0,001: mai stimati dalle carte (un comandante si
   gioca anche altrove), ma unico candidato appena il comandante avversario è visto (ADR-0046). Costo:
   ~9 richieste in più per aggiornamento. Il limite per formato del catalogo passa da 80 a 500 (il
   catalogo pubblicato sul nostro sito resta sotto 80 finché un'estensione supportata controlla 80).
4. **Revisione della cache live** (`revision`, ora 2): un formato salvato da una revisione precedente
   viene riletto una volta; nel frattempo la copia salvata resta in uso.
5. **Esecuzione interrotta** (aggiunta 2026-12-17, dopo le prime prove reali: cache vuota). Il limite
   orario era timbrato all'inizio dell'esecuzione (`checkedAt`): un service worker fermato a metà
   (estensione ricaricata 1,2 s dopo l'installazione; poi fermato da inattivo, riprodotto in Chromium
   con `ServiceWorker.stopAllWorkers`) lasciava zero formati e ogni richiesta successiva veniva saltata
   in silenzio. Ora l'inizio è segnato a parte (`startedAt`) e `checkedAt` solo quando l'esecuzione
   finisce, bene o con un errore (sito giù, 429/503: il limite orario resta). Un `startedAt` trovato
   da un'esecuzione nuova è sempre di un'esecuzione morta (un solo service worker alla volta, e nello
   stesso worker non partono mai due esecuzioni): si riprova subito, al primo stimolo o al primo avvio
   del worker (il controllo all'avvio, se non è dovuto, non fa richieste), e il log lo dice
   (`metagame.live-updated … unfinished`). Una prima versione aspettava 2 minuti dall'inizio e
   dipendeva da uno stimolo successivo: la popup aperta subito dopo non faceva nulla. È l'unico caso in
   cui le stesse richieste possono ripetersi entro l'ora: una lettura che non è mai arrivata.

**Alternative scartate.**
- **MTGGoldfish come fonte.** Esclusa da ADR-0019 (Terms of Use: uso "personal, non-commercial",
  niente riproduzione senza consenso). Inoltre misura MTGO e tornei, non le partite di endstep.cc:
  il metagame del client è la fonte più fedele per l'avversario che si ha davanti, ha già la finestra
  di 30 giorni e nomina i mazzi Commander per comandante.
- **Ripubblicare il metagame di endstep.cc dal nostro sito** (seme e `/meta/archetypes.json`
  generati dal workflow settimanale): ridistribuirebbe dati di terzi; da valutare solo con il
  consenso di endstep.cc. Il catalogo curato resta il fallback dei primi minuti dopo l'installazione.
- **Riprendere un'esecuzione incompleta dopo pochi minuti**: l'informativa promette "al massimo una
  volta l'ora"; i formati del giocatore vengono già letti per primi.

**Conseguenze.** Contratto `METAGAME_API` con la pagina (`page`, `pageSize` 50). Nessun nuovo
permesso, nessun nuovo dato inviato, telemetria invariata, informativa invariata (stesse richieste
anonime a endstep.cc, stessa frequenza). Content script di gioco +61 B gzip (115 611 / 115 712 B).
Test di regressione `pauper-spy-regression.test.ts` (estratto del metagame live del 2026-12-17).
