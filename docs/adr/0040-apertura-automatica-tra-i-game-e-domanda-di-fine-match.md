# ADR-0040 — L'overlay si apre sempre tra un game e l'altro; la domanda di fine match c'è sempre

**Stato:** accettata · 2026-12-16 (implementata: `apps/extension/src/entrypoints/endstep.content/OverlayApp.tsx`,
`packages/ui/src/overlay/{Overlay.tsx,types.ts,i18n/*.ts}`)

**Contesto.**
- ADR-0037 apriva l'overlay ridotto a icona tra un game e l'altro solo se c'era già un piano per il
  matchup (guida salvata o cambi delle partite passate). La prima volta contro un archetipo, o con una
  stima dell'avversario sotto il 50 %, l'overlay restava chiuso proprio mentre il giocatore fa
  sideboard: il pannello «Piano di sideboard» (anche vuoto, ADR-0032) non si vedeva.
- ADR-0033 apre l'overlay a fine match per chiedere l'archetipo avversario, ma la domanda compariva
  solo con almeno una stima: se nessuna carta vista era riconosciuta dal catalogo (solo terre, resa al
  primo turno) l'overlay restava chiuso e il match veniva salvato senza risposta. I segnali di fine
  match (GAME_OUTCOME, punteggio che arriva alle vittorie necessarie, `isMatchOver`, uscita dalla
  partita con un game deciso) erano già tutti gestiti da `MatchSession`: il buco era nell'interfaccia.

**Decisione.**
1. **Tra i game si apre sempre.** Con `phase === 'between'` l'overlay ridotto si apre, piano o no, e
   si richiude da solo quando parte il game successivo. Come prima: la preferenza salvata
   (`overlay.collapsed.v1`) non viene toccata, e se il giocatore usa il pulsante nel frattempo la sua
   scelta resta.
2. **Stima incerta tra i game.** Senza un archetipo abbastanza sicuro per cercare il piano, al posto
   del pannello compare una riga: «Scegli l’archetipo per vedere il piano» (il selettore è nella colonna Avversario).
   Impostato l'archetipo, il piano compare. Nessun piano mostrato per una stima incerta (resta la
   regola di ADR-0032: mai il piano sbagliato). Testi brevi ed etichette riusate: `endstep.js` è al
   limite del budget per file (112 KB gzip).
3. **Domanda di fine match con selettore.** Sotto le stime, un `<select>` «Imposta l’archetipo» con gli
   altri archetipi del formato del match (tutti i formati se sconosciuto): una scelta risponde subito.
   Così la domanda (e l'apertura automatica) c'è anche senza stime. Senza catalogo non c'è niente da
   chiedere: nessuna domanda, come prima.

**Conseguenze.**
- Un click in più per chi tiene l'overlay chiuso anche tra i game: si richiude da solo al game
  successivo, oppure con `Esc`. Accettato: il sideboard è il momento in cui TapLens serve di più.
- Le stime restano i pulsanti principali; il selettore è una riga in più nella sola domanda di fine
  match. «Altro» resta per i mazzi fuori meta.
- Test: unitari in `OverlayApp.test.tsx` e `Overlay.test.tsx`; E2E in
  `own-deck-and-sideboarding.spec.ts` (overlay ridotto: apertura al sideboard senza piano, chiusura al
  game 2, domanda a fine match con scelta dal selettore).
