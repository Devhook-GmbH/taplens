# ADR-0024 — Modalità spettatore: la partita guardata si mostra, non si registra

**Stato:** accettata · 2026-12-14 (implementata: `packages/shared/src/endstep/contract.ts`,
`protocol.ts`, `tracker.ts`, `apps/extension/src/lib/detection/match-detector.ts`,
`lib/tracking/endstep-tracking.ts`, `packages/ui/src/overlay/Overlay.tsx`). Estende ADR-0015.

**Contesto.** Su endstep.cc si può guardare la partita di altri. L'adapter (ADR-0015) prende il
posto dello spettatore dal DOM (`[data-board-view="own"]`) e lo tratta come "proprio": una partita
guardata finirebbe nello storico, nelle statistiche, nel catalogo mazzi (ADR-0019), nella telemetria e
nella sincronizzazione dell'account. Il game root del client porta `data-spectate="false"` mentre si
gioca (fixture 2026-12-13); un flag di spettatore nel flusso non compare nelle catture (partite
giocate).

**Decisione.**
1. **Due segnali indipendenti, basta uno.** DOM: il game root corrisponde a
   `GAME_SELECTORS.spectatorRoot` (`[data-spectate="true"]`, attributo osservato). Flusso: uno stato
   completo con un flag esplicito in lista bianca (`spectatorFlagKeys`, `viewerRoleKeys`), in cima
   o un solo livello sotto, in un oggetto stanza/tavolo (`spectatorScopeKeys`: `room`, `match`,
   `game`, `table`) o nella voce dello spettatore (`viewerKeys`: `viewer`, `you`, `self`, `me`),
   oppure in cui
   **ogni** giocatore ha una mano non vuota inviata solo come segnaposto nascosti: nessun posto è dello
   spettatore. Mano vuota, assente o in parte nominata ⇒ nessuna prova (mai un falso spettatore per
   chi gioca senza carte in mano). Il ponte porta solo `{ kind: 'spectator', reason }`.
2. **Blocco persistente fino all'uscita dallo schermo di gioco:** il tracker abbandona la
   `MatchSession` senza eventi (`abandon()`), ignora le carte proprie (niente probabilità di pesca,
   niente prove per il riconoscimento del mazzo) e non assegna posti. Secondo blocco nella
   composizione: con la modalità attiva nessun `match:save` e nessun `deck:sync-library`. Senza
   partita salvata non esistono domanda sull'archetipo, telemetria né sincronizzazione.
3. **Overlay:** una nota di stato ("Modalità spettatore — la partita non verrà registrata"), le carte
   pubbliche di ogni giocatore della partita in corso, nessuna colonna del mazzo né probabilità.
   Tutto in memoria: le carte si scartano a fine partita, lo stato a fine match e all'uscita.

**Conseguenze.** `CONTRACT_VERSION` 2026.12.14, poi 2026.12.15 (chiavi annidate). Un posto
mancante o `null` non è mai una prova da solo; anche le chiavi annidate sono dedotte, non catturate. Il valore `data-spectate="true"` è dedotto
dall'attributo osservato, non ancora catturato in una partita guardata: da verificare con una
cattura reale e da aggiungere alle fixture; se il flusso usa chiavi diverse, aggiornare la lista
bianca. Nel dubbio si sbaglia per difetto: una partita non registrata, mai una registrata per errore.
