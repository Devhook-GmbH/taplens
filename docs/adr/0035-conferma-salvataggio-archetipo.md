# ADR-0035 — Conferma visibile della risposta di fine match

**Stato:** accettata · 2026-12-16 (implementata: `packages/ui/src/overlay/{Overlay,types}.tsx` e i
dizionari, `apps/extension/src/entrypoints/endstep.content/OverlayApp.tsx`,
`lib/tracking/endstep-tracking.ts`)

**Contesto.** Dopo un clic su un archetipo (o «Altro») nella domanda di fine match (ADR-0033), la
domanda spariva e l'overlay, se si era aperto da solo, tornava subito all'icona: il giocatore non
sapeva se la risposta fosse stata salvata.

**Decisione.**
1. Al clic, al posto della domanda compare per **1,3 s** una riga con segno di spunta,
   «Salvato: {archetipo}» («Altro» per un mazzo fuori meta), nelle 5 lingue; poi l'overlay si
   richiude come il giocatore l'aveva lasciato. Il salvataggio parte subito: si allunga solo la vista.
2. **Mai un falso «Salvato».** `confirm` ora risolve `true` a salvataggio avvenuto, `false` se non è
   riuscito: in quel caso la riga sparisce subito (l'errore resta nel log diagnostico).
3. **Il giocatore comanda.** Riducendo l'overlay a mano (pulsante o Esc) durante la conferma, si
   richiude subito e la conferma non ritorna; «Salta» non mostra alcuna conferma.
4. **Accessibilità.** La riga è un `role="status"` e prende il focus (il pulsante cliccato non esiste
   più): la tastiera resta nell'overlay, Esc funziona, lo screen reader la legge.

**Conseguenze.** Lo script in partita cresce di poche centinaia di byte. Il tempo è una costante
(`SAVED_NOTICE_MS`), coperta da test con timer finti.
