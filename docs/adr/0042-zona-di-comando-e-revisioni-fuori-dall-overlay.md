# ADR-0042 — Zona di comando nel confronto delle liste; niente revisioni nell'overlay

**Stato:** accettata · 2026-12-16 (implementata: `packages/shared/src/domain/{command-zone.ts,client-deck.ts,deck-sync.ts}`,
`packages/ui/src/overlay/{Overlay.tsx,types.ts,i18n/*.ts}`, `apps/extension/src/lib/overlay/view-model.ts`)

**Contesto.**
- In un match Commander dal vivo, un mazzo mai modificato («Deadpool») è stato registrato con una
  revisione `+0/−1` e l'overlay mostrava `Rev +0/−1` accanto al nome (lista 93/99).
- Causa: il client elenca lo stesso mazzo in due modi. Il mazzo salvato (`/api/decks/:id`, ADR-0022)
  conta il comandante nella lista (100 carte); la lista registrata per il match (`myDeck`, ADR-0025) e
  il prompt di sideboard contengono solo il grimorio (99): il comandante parte dalla zona di comando.
  `reconcileClientDeck` tratta la lista del client come completa, quindi 100 contro 99 = «−1».
  All'inverso, un mazzo salvato prima dalla lista del match (99) e poi letto con il comandante dava
  `+1/−0` in `syncExternalDecks`.
- ADR-0025 mostrava nell'overlay il badge `Rev +X/−Y`: durante la partita non aiuta a giocare
  (regola «zero clutter») e il confronto vero sta nella vista Mazzi della dashboard.

**Decisione.**
1. **Stessa lista a parte la zona di comando** (`commandZoneOmission`, `sameDeckList`): due liste sono
   lo stesso mazzo se una è l'altra senza 1–2 carte singole non base (comandante, partner,
   background) e nient'altro cambia. Vale solo per un mazzo che può avere zona di comando: formato
   Commander o Brawl, oppure lista singleton (Duel Commander letto come «other», Oathbreaker…). Un
   mazzo da 60 con una carta tolta resta una revisione.
2. **Riconciliazione** (`reconcileClientDeck`): la lista del match senza comandante è la lista
   salvata (lista corrente, base o revisione nota), mai una nuova revisione. Un mazzo rilevato dal
   gioco (comandante visto in zona di comando) si completa con la zona di comando.
3. **Sincronizzazione** (`syncExternalDecks`): se la lista giocata manca dei comandanti che il client
   elenca, li riprende (`withCommandZone`): li restituisce alla revisione corrente che li aveva tolti
   (`+1/−2` diventa `+1/−1`; una revisione rimasta vuota sparisce), altrimenti li aggiunge alla lista
   base. Mai una revisione.
4. **Pulizia dei dati già salvati** (`withoutCommandZoneRevisions`): le revisioni fantasma già in
   IndexedDB (nessuna carta aggiunta, tolte solo carte da zona di comando) vengono eliminate la
   prima volta che il mazzo passa da riconciliazione o sincronizzazione, e il mazzo è salvato. Nessuna
   migrazione Dexie: lo schema non cambia. I match che puntano a una revisione eliminata contano
   come lista base (`deckRevisionStats`).
5. **Overlay senza revisioni.** Il badge `Rev +X/−Y` esce dall'overlay (tipo `DeckBadge` della UI,
   etichette nelle 5 lingue); restano «Esatto» e «Sincronizzato». Le revisioni restano nel dominio,
   nel filtro e nelle statistiche per revisione della dashboard.

**Conseguenze.**
- Se un mazzo Commander viene modificato e il match arriva prima della lettura del mazzo salvato,
  la revisione registrata include ancora il comandante tra le carte tolte (`+1/−2`). La lettura
  successiva del mazzo salvato la corregge (punto 3). Per distinguerlo subito servirebbe sapere quali
  carte sono i comandanti al momento della cattura (campo dedicato nel mazzo): rimandato.
- Il riconoscimento dalle carte viste (`recognizeDeck`) non cambia: con i mazzi sincronizzati
  completi il comandante visto in gioco è già nella lista.
- Test: `packages/shared/src/__tests__/command-zone.test.ts` (regressione Commander 99 + 1, mazzo
  da 60 invariato, modifiche vere, pulizia delle revisioni fantasma), `Overlay.test.tsx` e
  `view-model.test.ts` (nessun badge di revisione nell'overlay).
