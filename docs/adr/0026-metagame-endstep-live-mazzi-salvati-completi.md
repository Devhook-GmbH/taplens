# ADR-0026 — Metagame live di endstep.cc, tutti i mazzi salvati, overlay che non si spegne

**Stato:** accettata · 2026-12-15 (implementata: `packages/shared/src/metagame/endstep-metagame.ts`,
`packages/shared/src/endstep/{contract,deck-library-projection,deck-library,bridge}.ts`,
`apps/extension/src/lib/metagame/endstep-metagame-sync.ts`, `lib/decks/deck-index.ts`,
`lib/tap/fetch-tap.ts`, `packages/ui/src/overlay/OverlayErrorBoundary.tsx`). Estende ADR-0019 e ADR-0025; estesa da ADR-0048 (catalogo aggiornato in partita, terre base, tutti i comandanti); limite di 100 richieste e stop sotto la riserva sostituiti da ADR-0049; tutti i mazzi elencati in ADR-0051.

**Contesto.** Segnalazione da una partita Premodern reale: il cerchietto in basso a destra resta
grigio ("temporaneamente non disponibile", cioè il fallback dell'error boundary: l'overlay era
andato in errore e non tornava più fino al ricaricamento); mazzi salvati non importati tutti; avversari
classificati sul nostro catalogo curato (nella riproduzione un controllo UW Premodern risultava
"Terrageddon 7 %"). Studiato in sola lettura il tracker open source (MIT) dello stesso client
(`mcouzinet/Endstep-Tracker`, commit `68d472a`): nessun codice copiato, solo i fatti del protocollo,
verificati dal vivo il 2026-12-15 sull'API pubblica.

- **Metagame pubblico** (`/api/metagame/v1`, senza autenticazione): `formats` (con
  `derivationVersion`), `{formatId}/decks` (archetipi per quota), `{formatId}/decks/{slug}/cards`
  (carte per tasso di gioco). 300 richieste/min per client (`x-ratelimit-*`, 429/503), nessun ETag,
  `If-Modified-Since` ignorato; nessun header CORS per le origini di un'estensione.
- **Mazzi dell'utente**: `GET /api/decks` = elenco senza carte (`id, name, formatId, cardCount,
  folderId`), `GET /api/folders` = cartelle, `GET /api/decks/{id}` = lista completa
  (`cards`, `sideboard`, `commanders`). Il client li chiede con un bearer in memoria.
- **Termini di endstep.cc**: niente strumenti per informazioni nascoste o vantaggi sleali; niente
  traffico eccessivo né aggiramento dei limiti di frequenza.

**Decisione.**
1. **Metagame live** (background, mai dalla pagina di gioco): `EndstepMetagameSync` legge i formati
   che mappano sui nostri (Duel Commander = `commander`; Canadian Highlander escluso), al massimo una
   volta l'ora e solo quelli con `derivationVersion` cambiata o più vecchi di 7 giorni, prima i formati
   dei mazzi del giocatore. Educato: 2 richieste alla volta, massimo 100 per esecuzione, stop appena
   restano meno di 150 richieste nella finestra del client o su 429/503 (riprende all'esecuzione
   dopo). Anonimo: `credentials: 'omit'`, nessun referrer. Per formato: i primi 40 archetipi per
   quota, firma = 30 carte non base più giocate (≥ 20 %), peso = tasso di gioco, id
   `formato-nome` come il catalogo curato (le guide e gli scambi appresi restano agganciati). Ogni
   elemento è validato da solo; un formato con meno di 3 archetipi usabili tiene la lista precedente.
   Il risultato sostituisce quel formato nel catalogo in uso (seme o copia pubblicata, ADR-0019), che
   resta il fallback, con la tabella di legalità. `host_permissions` su `https://endstep.cc/*`: stesso
   host dei content script, nessun nuovo avviso all'installazione.
2. **Tutti i mazzi salvati, tutti i formati.** Il tap legge in modo passivo le risposte della pagina a
   `/api/decks` e `/api/folders` (proiezione senza carte, solo id UUID, percorsi cartella); il
   background (`deck-index.ts`) risponde quali mazzi sono nuovi o cambiati (nome, formato, numero di
   carte, o lettura più vecchia di 7 giorni) e solo quelli vengono letti per intero dal tap: `GET`
   same-origin, uno alla volta, ≤ 60 per elenco, **solo i cookie del browser**; nessun header della
   pagina e nessun token viene mai letto, copiato o aggiunto. Al primo 401/403/429/5xx le letture si
   fermano fino al ricaricamento: se il server esige il bearer, resta il percorso passivo di ADR-0025
   (mazzo aperto sul sito, `myDeck` a inizio partita). Un mazzo di formato non nostro entra come
   `other` (prima veniva scartato); i comandanti contano nel mazzo principale. Un mazzo cancellato in
   TapLens non viene riletto a ogni visita (solo se cambia sul client o lo si apre lì).
3. **Overlay resiliente.** L'error boundary riprova dopo 3 s (massimo 3 errori al minuto, poi resta
   l'icona) e registra nel log diagnostico nome, messaggio (troncato e redatto) e componente; i passi
   di dominio dell'overlay (formato, stime, view-model) degradano invece di lanciare. La causa della
   segnalazione Premodern non è stata riprodotta (unit, E2E con 5 layout): il log dirà quale passo.

**Alternative scartate.** Riusare il bearer della pagina per leggere i mazzi: è un token di
sessione, contro ADR-0015/0025. Scraping di MTGGoldfish: escluso da ADR-0019.

**Conseguenze.** Contratto `2026.12.15.2`. Informativa privacy aggiornata nelle 5 lingue (richieste a
endstep.cc). Cache locali `metagame.endstep.v1` (~0,4 MB al massimo) e `decks.endstep-index.v1`.
Forme dei mazzi mappate dal tracker di riferimento: la prima sessione reale deve confermarle.
