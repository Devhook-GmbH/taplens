# ADR-0037 — Stessa build tra pagine e background, scambi subito in memoria, pagina Mazzi, marchio dell'editore

**Stato:** accettata · 2026-12-16 (implementata: `apps/extension/build-id.ts`, `lib/build-check.ts`,
`lib/decks/client-deck-service.ts`, `entrypoints/{background.ts,endstep.content/OverlayApp.tsx}`,
`entrypoints/dashboard/{Dashboard,DecksPanel,WinRateTrend,GuidesPanel,deck-insights,deck-pdf,deck-sheet,Shell}.ts(x)`,
`packages/shared/src/pdf/text-pdf.ts`, `packages/shared/src/endstep/tracker.ts`,
`packages/ui/src/{brand/publisher-mark.ts,icons/PublisherMark.tsx,overlay/Overlay.tsx}`)

**Contesto.** Dopo l'ADR-0036 la vista Sideboard mostrava «I tuoi piani non sono stati caricati»,
nessun archetipo e «Questo mazzo non ha sideboard» anche per mazzi completi; le guide salvate non
comparivano né nel PDF. Riprodotto su una copia dei dati reali: dati e handler sono corretti. La
causa è una build mista: le pagine dell'estensione si leggono dal disco all'apertura, mentre il
service worker in background resta quello avviato finché l'estensione non viene ricaricata. Una
dashboard nuova parlava con un background vecchio, senza `sideboard:matchups` e con un `guide:save`
che leggeva `inText`/`outText` (guida salvata vuota). Inoltre gli scambi fatti in partita
arrivavano in memoria solo a fine match, l'overlay non si apriva da solo tra i game, la pagina Mazzi
era una lunga lista con intestazioni di formato ripetute e senza analisi.

**Decisione.**
1. **Build id.** `build-id.ts` calcola un hash dei sorgenti di runtime (deterministico: stessi
   sorgenti ⇒ stesso id, AMO ricostruisce byte per byte), compilato in ogni bundle. Il background
   risponde a `runtime:build` (primo handler registrato); la dashboard lo chiede all'apertura
   (`checkBackgroundBuild`): un id diverso o nessun handler ⇒ avviso con «Ricarica TapLens»
   (`runtime.reload()`); una pagina orfana (contesto invalidato) ⇒ «Ricarica la pagina».
2. **Editor robusto.** I selettori Dentro/Fuori si riempiono subito dalle carte del mazzo, mai dal
   caricamento dei piani; se i piani non si caricano, l'editor resta usabile con gli archetipi del
   catalogo e un pulsante Riprova.
3. **Scambi subito in memoria.** Il tracker espone l'id del match. Quando il giocatore conferma la
   sideboard tra i game, l'overlay invia `sideboard:observed` (mazzo, formato, archetipo, scambi); il
   background lo valida e lo tiene in `storage.session` (sul dispositivo, al massimo 8 match, uno per
   match). `listDeckMatchups` lo tratta come il match in corso: la tabella dei piani e il PDF lo
   mostrano subito; al salvataggio del match (stesso id) la voce sparisce, mai contata due volte.
   Mantenere il mazzo di gara 1, formato ignoto o input non valido: ignorati. La dashboard ricarica i
   piani quando la scheda torna visibile.
4. **Overlay tra i game.** Con una guida (anche solo note) o scambi ricordati per il matchup,
   l'overlay chiuso si apre da solo tra i game e si richiude all'inizio del game successivo, senza
   toccare la preferenza salvata (stesso meccanismo dell'ADR-0033); se il giocatore lo apre o chiude
   nel frattempo, vale la sua scelta. Senza piano resta com’è (superato da ADR-0040: si apre sempre). La guida ha un titolo e le note
   un'etichetta «Note».
5. **Pagina Mazzi.** Filtri di formato (solo i formati con mazzi, nell'ordine Pauper, Premodern,
   Modern, Standard, Pioneer, Commander, poi gli altri) e ricerca per nome, cartella o carta; una
   scheda compatta per mazzo (formato, record, barra della percentuale, partite, ultima partita).
   La scheda apre il dettaglio: statistiche, andamento della percentuale di vittorie (una serie, un
   colore, riferimento al 50 %, tabella equivalente), percentuale per archetipo avversario, lista
   con copie, modifiche alle carte (ADR-0019) e azioni rapide: guida di sideboard (apre la vista
   Sideboard su quel mazzo) ed export del PDF in due pagine.
6. **Marchio dell'editore.** Il simbolo dell'editore è un asset del marchio (`PUBLISHER_MARK`,
   riempito con il colore corrente); nome e URL restano configurazione (`WXT_COMPANY_NAME`,
   `WXT_COMPANY_URL`). Nella sidebar: «Realizzato da [simbolo] nome» come unico link. Nel PDF il
   piè di pagina riporta lo stesso credito con il nome completo (sostituisce «by {editore}» senza
   forma giuridica dell'ADR-0036) e un'annotazione link verso l'URL (solo http/https).

**Conseguenze.** Un'estensione non pacchettizzata ricostruita senza ricaricarla ora lo dice invece
di fallire in silenzio. Gli scambi di un match abbandonato restano visibili fino alla chiusura del
browser (poi solo i match salvati contano). La dashboard cresce di qualche KB (budget in
`tools/quality/src/budgets.ts`). Il simbolo dell'editore è l'unico elemento grafico aziendale nel
repository; cambiare editore significa cambiare quell'asset insieme alle variabili.
