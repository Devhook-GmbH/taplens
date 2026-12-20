# ADR-0059 — Schermata tra i game: non è uscire dal match; la lista base del sideboard

**Stato:** accettata · 2026-12-20 (`apps/extension/src/lib/detection/match-detector.ts`,
`packages/shared/src/endstep/{contract,tracker}.ts`, `apps/extension/src/lib/tracking/endstep-tracking.ts`).
Estende ADR-0015, ADR-0025, ADR-0050 e ADR-0053. Contratto `2026.12.20.1`.

**Contesto.** Segnalazione dal vivo (Bo3): 4 carte già nel main deck registrate come "in" nel
sideboarding. Il giocatore le aveva tolte per il game 2 e rimesse per il game 3. Letto il bundle
pubblico del client (2026-12-20, solo lettura):
- `SIDEBOARD_SUBMIT.orderedCards` = posizioni crescenti in `cardOptions` delle carte nel main al
  momento della conferma: spostare una carta fuori e di nuovo dentro prima di confermare non cambia
  la risposta. L'ipotesi "spostamenti intermedi" è esclusa.
- Il prompt del game 3 elenca il main del game 2 ("il mazzo come è dopo i tuoi cambi").
- `GameView` mostra, **al posto** di `[data-testid="game-root"]`, una schermata "Sideboarding for
  game N…" (senza hook propri) quando il game è finito, il match no, e lo stato non porta ancora un
  prompt di sideboard. L'URL resta `/game/{id}`.

Catena del difetto, riprodotta nei test: il game root sparisce → il detector dice `idle` →
`tracker.left()` chiude il match a metà (salvato come match separato) e dimentica il mazzo del client
→ il prompt del game 3 arriva in un `GAME_DELTA` senza punteggio → contato come prompt del game 1 →
il main del game 2 diventa la lista base → rimettere le carte tolte risulta "in" (con le entrate del
game 2 come "out"). Lo stesso succedeva dopo un ricaricamento della pagina tra i game.

**Decisione.**
1. **Contratto:** `GAME_ROUTE` (`/game/{id}`). Se il game root sparisce mentre la pagina è ancora su
   quella rotta, il detector resta `in-game` (schermata tra i game), cerca di nuovo il game root
   (anche su attività del tap) e controlla la rotta una volta al secondo, solo finché il game root
   manca. Uscire dalla rotta = uscire dal game, come prima.
2. **Tracker:** un prompt letto prima di qualsiasi punteggio o game (delta dopo un ricaricamento o un
   reset) non viene attribuito: lui e la sua risposta aspettano il primo punteggio, che dice quale
   game prepara. Non diventa mai la lista del game 1. Se il game inizia prima di un punteggio, il
   prompt viene scartato: meglio nessun cambio registrato che cambi inventati.
3. Diagnostica: una risposta a un prompt in attesa conta come `answer`, non come `unpaired-submit`.

**Conseguenze.** Nessun cambio a protocollo, bridge, schemi, telemetria o privacy (la rotta è letta
solo nel content script, mai inviata). I match registrati prima del fix possono avere un Bo3 diviso in
più match e piani di sideboard sbagliati: non vengono corretti automaticamente (dati locali
dell'utente). Da confermare dal vivo con un Bo3: un solo match salvato, `sideboard.recorded game 3`.
