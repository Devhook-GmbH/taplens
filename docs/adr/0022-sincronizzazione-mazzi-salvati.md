# ADR-0022 — Mazzi salvati sul client di gioco: sincronizzazione in sola lettura, per formato e cartella

**Stato:** proposta · 2026-12-14, aggiornata 2026-12-15 (implementati dominio, archiviazione,
interfaccia e proiezione: `packages/shared/src/domain/deck-sync.ts`,
`packages/shared/src/endstep/bridge.ts`, `endstep/deck-library-projection.ts`,
`apps/extension/src/lib/decks/deck-library-sync.ts`, `DecksPanel.tsx`; cattura accesa il
2026-12-15 dal tap `fetch` di ADR-0025 sulla risposta del singolo mazzo, `GET /api/decks/{uuid}`)

**Contesto.** Incollare una lista è l'unico modo per avere un mazzo completo (probabilità di pescata
esatte dalla prima partita). Il giocatore ha già i suoi mazzi salvati su endstep.cc, organizzati per
formato e cartella. Il traffico con cui il client carica quei mazzi (endpoint o socket, forma dei
dati) **non è ancora mappato**: serve un'ispezione con un account reale, a mano (skill
`endstep-contract`), e non va indovinato.

**Decisione.**
1. **Cattura (da fare dopo la mappatura):** come ADR-0015, uno script `world: 'MAIN'` legge in sola
   ricezione la risposta che elenca i mazzi dell'utente e la proietta subito su una lista bianca:
   id del mazzo sul client, titolo, formato, cartella, nomi delle carte e copie. Token, id utente,
   proprietari, condivisioni e date non escono mai dallo script. Finché non è mappata, nessuno
   script la legge e niente posta il messaggio.
   **Proiezione pronta, non collegata (2026-12-15):** `projectDeckLibrary`
   (`endstep/deck-library-projection.ts`, senza Zod come `protocol.ts`, per lo script `MAIN`)
   accetta le forme comuni di un'API di mazzi, senza indovinare quale usa il client: lista in cima
   o dentro `decks`/`data`/`items`/`results` (un solo livello), albero `folders[].decks`; alias per
   id (`id`/`deckId`/`uuid`), titolo (`name`/`title`), formato (`format`/`formatName`/`legality`,
   via `normalizeFormatName`: formato ignoto ⇒ mazzo scartato), cartella
   (`folder`/`folderName`/`category`/`tag`/`tags[0]`), liste (`mainboard`/`main`/`cards`…,
   `sideboard`/`side`; voci `{name|cardName, count|quantity|qty|amount}`, `{card:{name}}`, mappa
   nome → copie, o `board`/`zone`/`section` per separare la sideboard; maybeboard e simili esclusi).
   Costruisce oggetti nuovi da primitivi, unisce i doppioni, rispetta i limiti
   (`DECK_LIBRARY_LIMITS`, unica fonte anche per lo schema Zod) e non lancia mai. Token, utenti,
   e-mail, link di condivisione e date non escono (test dedicati). Nessuno script la chiama finché
   una cattura reale non conferma la forma.
2. **Ponte:** messaggio `deck-library` (`BridgeExternalDeckSchema`, `strictObject`, limiti di
   dimensione), rivalidato nel content script e di nuovo nel background.
3. **Dominio (`syncExternalDecks`, puro):** un mazzo nuovo diventa un mazzo `synced` con il link
   `external: { source: 'endstep', id }`; se la lista principale cambia, si registra una revisione
   `+X / −Y` rispetto alla lista salvata e diventa quella corrente (`currentRevisionId`); tornare a una
   lista già vista la riusa; un cambio troppo grande (più di 30 carte, o revisioni finite) apre un
   mazzo nuovo e quello vecchio tiene storia e partite. Nome, formato, cartella e sideboard seguono il
   client; un mazzo sparito dal client non viene mai cancellato.
4. **Lista in gioco:** probabilità di pescata, PDF e conteggio del popup usano `currentList`; le
   partite con il mazzo attivo vanno sulla revisione corrente.
5. **Dashboard:** mazzi raggruppati per formato e poi per cartella. L'import da testo diventa
   un'azione secondaria ("Importa da testo"). I testi promettono la sincronizzazione solo quando la
   cattura sarà attiva.

**Privacy.** Dati solo locali (come ogni mazzo); con l'account opzionale la cartella viaggia insieme
al mazzo, nel proprio account. Nessun cambio alla telemetria.
