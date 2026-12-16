# ADR-0041 — Scheda condivisibile del mazzo, vittorie di mano/di pesca, note sui match, import intelligente

**Stato:** accettata · 2026-12-16 (implementata: `apps/extension/src/entrypoints/dashboard/{share-card.ts,SharePanel.tsx,DecksPanel.tsx,MatchesView.tsx}`,
`apps/extension/src/components/DeckImportDialog.tsx`, `packages/shared/src/domain/{decklist.ts,deck-text-analysis.ts,stats.ts}`,
`packages/shared/src/schemas/match.ts`, `tools/quality/src/budgets.ts`)

**Contesto.**
- I giocatori condividono i risultati (5-0, league) su Discord e X, ma dal dettaglio di un mazzo non
  c'era un modo rapido per ottenere un'immagine pulita con lista e record.
- Il dettaglio del mazzo non mostrava la percentuale di vittorie di mano e di pesca, e la cronologia
  non permetteva di annotare un match («tenuta mano con 1 terra, punito»).
- L'import da testo chiedeva sempre nome e formato a mano, anche quando la lista (Arena, Moxfield,
  MTGGoldfish, MTGO/endstep.cc) li dice già o le carte bastano a dedurli.

**Decisione.**
1. **Scheda PNG.** Nel dettaglio del mazzo, «Condividi immagine» apre un'anteprima e offre «Scarica
   PNG» e, dove il browser accetta immagini negli appunti, «Copia immagine» (se la copia viene rifiutata
   si scarica il PNG). La scheda (1200×675, a densità 2×) è disegnata su un `<canvas>` fuori schermo,
   senza librerie né rete: nome, formato, record, % di vittorie, di mano/di pesca, lista (con «+N altre»
   se non entra) e il marchio TapLens con l'editore da configurazione (`WXT_COMPANY_NAME` /
   `WXT_COMPANY_URL`). Colori e font sono i token del tema attivo (variabili CSS), «Tabletop» compreso.
   Il disegno è un chunk caricato solo su richiesta; il layout è una funzione pura testata.
2. **Di mano / di pesca.** Calcolata partita per partita (`playDrawSplit`): le partite senza risultato
   non vengono mai indovinate; i match finiti senza alcun risultato di partita sono contati a parte.
3. **Note sui match.** Campo opzionale `note` nel `MatchSchema` (1–280 caratteri, una riga). I record
   esistenti restano validi, i backup lo includono e lo rileggono; una versione precedente che riceve
   un match con nota via sync lo salta senza errori (comportamento già previsto). La nota è solo
   locale: non entra mai in telemetria, diagnostica o segnalazioni; viaggia solo nel backup e nella
   sincronizzazione scelta dal giocatore (informativa privacy aggiornata, sezione 10). Un nuovo
   salvataggio dello stesso match dal gioco non la cancella.
4. **Import intelligente.** Il parser legge anche il blocco «About/Name» di Arena, intestazioni con
   conteggio («Sideboard (15)»), titoli per tipo di carta, codici set tra parentesi quadre, «// Sideboard»,
   «Name:» / «Format:» e un commento iniziale come titolo; il compagno va in sideboard. Il background
   (che ha il catalogo) analizza il testo incollato (`deck:analyze`): titolo, carte per sezione e formato
   probabile con le stesse regole del rilevamento in partita (ADR-0019: dimensione, legalità, Pauper).
   Il dialogo compila nome e formato solo se il giocatore non li ha già scelti e mostra i formati
   compatibili come pulsanti.
5. **Budget.** Totale JS dell'estensione 297 → 301 KB (decisione del titolare): 299,6 KB Chrome /
   299,7 KB Firefox misurati con `pnpm quality`, dopo aver tagliato otto stringhe. Nessuna nuova
   dipendenza; lo script in partita non cambia.

**Conseguenze.**
- Margine di budget ~1,3 KB: le prossime funzioni della dashboard dovranno riusare stringhe e codice.
- La scheda non include carte immagine (solo testo): niente richieste esterne, nessun asset di terzi.
- Test: unitari per parser, analisi del formato, `playDrawSplit`, nota (schema e normalizzazione),
  layout e disegno della scheda, dialogo di import, note e pannello di condivisione.
