# ADR-0030 — Memoria di sideboard per matchup: (mazzo, formato, archetipo), ultima scelta

**Stato:** accettata · 2026-12-15 (modifica il punto 5 di ADR-0025; implementata:
`packages/shared/src/domain/{deck-fingerprint,sideboard-learning,client-deck}.ts`,
`metagame/catalogue.ts` `archetypeFormat`, `apps/extension/src/lib/decks/client-deck-service.ts`,
`lib/tracking/endstep-tracking.ts` `choose`, `entrypoints/endstep.content/OverlayApp.tsx`)

**Contesto.** Il pannello «I tuoi ultimi cambi contro {archetipo}» (ADR-0025) aveva tre lacune:
- mescolava i mazzi della stessa *famiglia*, cioè dello stesso archetipo: i cambi di «Flicker v2»
  comparivano giocando «Flicker»;
- non controllava il formato in modo esplicito;
- mostrava una maggioranza sulle ultime 5 partite, quindi una nuova scelta compariva solo dopo 2-3
  partite, nonostante il titolo dica «ultimi cambi».

Una correzione dell'archetipo fatta in partita, poi, si perdeva se la domanda di fine partita veniva
ignorata o chiusa. La partita finiva così sotto la stima che il giocatore aveva appena corretto.

Riletto `mcouzinet/Endstep-Tracker` (MIT, commit `68d472a`, sola lettura, nessun codice copiato).
`sidePlan` è lo stesso algoritmo di ADR-0025. Il mazzo si riconosce dal **nome** (`sameDeck`), meno
robusto della nostra riconciliazione per lista, quindi non c'è nulla da adottare.

**Decisione.**
1. **Chiave stretta.** Una partita passata conta solo se coincidono tutte e tre le dimensioni:
   - **mazzo**: il mazzo stesso o una sua copia salvata con la stessa impronta, mai altri mazzi
     dell'archetipo;
   - **formato**: `match.format` uguale; `other` (sconosciuto) non coincide mai;
   - **archetipo avversario**: quello impostato dal giocatore, altrimenti una stima con fiducia ≥ 0,5.

   Il formato è quello dell'archetipo nel catalogo in uso (gli id sono unici tra i formati),
   altrimenti quello del mazzo.
2. **Impronta del mazzo** (`deckFingerprint`). È la chiave della copia salvata del punto 1. Combina
   formato, mazzo principale e sideboard, con ogni carta sotto `cardKey` e le copie sommate, in
   ordine fisso. Nome, id e date non contano: un mazzo rinominato, importato due volte o riletto
   dal client resta lo stesso mazzo.

   Nella riconciliazione del mazzo del client (ADR-0025, punto 2), a parità di main vince il mazzo
   con la stessa sideboard, poi quello dello stesso formato, poi il più recente. Due versioni dello
   stesso main con sideboard diverse restano così due mazzi, ognuno con la sua memoria.
3. **Ultima scelta.** Il piano è l'ultimo game con cambi reali della partita più recente del matchup.
   Ogni game registra già il diff rispetto al main di gara 1. Tenere il mazzo invariato (`DECLINE`)
   non è una scelta e viene saltato. Una nuova scelta sostituisce il piano appena la partita è
   salvata. Per ogni cambio si conserva anche in quante partite del matchup è stato fatto.
4. **Correzione in partita conservata.** La scelta dell'archetipo nell'overlay arriva al tracking
   (`choose`) e viene salvata nella partita (`opponentArchetypeId`) a fine match, senza conferma.
   La telemetria parte ancora solo da `confirm`, quindi il contratto non cambia. Una nuova partita
   azzera la scelta.

   Correggere l'archetipo di una partita (in partita o dopo) la sposta di matchup. La memoria si
   ricalcola dallo storico e non è una copia separata, quindi non può restare indietro.

**Alternative scartate.**
- Un indice separato in `chrome.storage.local` per (mazzo, formato, archetipo): duplicherebbe lo
  storico in IndexedDB (ADR-0025) e diventerebbe vecchio quando il giocatore corregge un archetipo.
- Pesare la maggioranza per recenza: il risultato è meno prevedibile di «l'ultima volta hai fatto
  questo».
- La famiglia come ripiego: viola la chiave stretta.

**Privacy.** Nessun dato nuovo né nuove richieste. Tutto resta sul dispositivo e la telemetria è
invariata.

**Conseguenze.** Chi ha più mazzi dello stesso archetipo vede meno piani (solo quelli del mazzo in
uso), finché non gioca quel matchup con quel mazzo. Le guide scritte a mano (dashboard) restano per
(mazzo, archetipo) e sono già separate per formato tramite l'id dell'archetipo.
