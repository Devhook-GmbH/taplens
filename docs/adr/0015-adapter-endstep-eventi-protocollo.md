# ADR-0015 — Adapter endstep.cc: eventi del protocollo + attributi semantici

**Stato:** accettata · 2026-12-13 (implementata: `apps/extension/src/lib/tap`, `lib/tracking`, `packages/shared/src/endstep`).
Estesa da ADR-0025 (2026-12-15): risposte `GET` del client per formato e mazzo proprio, e in uscita
la sola risposta del giocatore al prompt di sideboard.

**Contesto.** Ispezione di una partita di pratica contro il bot (sessione guest, Bo3) su endstep.cc,
sola lettura. Fixture anonimizzate: `packages/shared/src/endstep/fixtures/game-stream-bo3.json`
(rete) e `apps/extension/src/lib/detection/fixtures/endstep-game.html` (DOM).

- **Rete.** Lo stato di gioco viaggia su `wss://<cell>.endstep.cc/play/<engine>/ws`, JSON con
  `type` e `protocolVersion` (oggi `1`): un `GAME_STATE` completo all'attach, poi `GAME_DELTA`
  (patch) e `GAME_EVENT` tipizzati — `GAME_STARTED` (chi inizia), `HAND_SETTLED` (mulligan),
  `TURN_BEGAN`, `LAND_PLAYED` / `SPELL_CAST` (`playerIndex`, `cardName`), `CARD_ZONE_CHANGE`
  (`zoneOwnerIndex`, `fromZone`/`toZone`), `GAME_OUTCOME` (vincitore), `GAME_OVER`;
  `matchScore` strutturato (`gameNumber`, `gamesPerMatch`, `winsBySeat`, `isMatchOver`).
  **Il server oscura le informazioni nascoste**: la mano avversaria arriva come
  `"Hidden card"`, `faceDown: true`, senza testo. Sugli altri socket passano credenziali
  (`REAUTH_OK.cellCredential.bearer`, ticket di attach).
- **DOM.** Ganci semantici stabili: `[data-testid="game-root"]`, `[data-board-view="own|other"]`
  con `data-board-seat`, carte `[data-card-id]` con `aria-label` = nome, pila
  `[data-zone="stack-display"] [data-stack-item-kind]`, `role="log"`. Punteggio, mano/pesca e
  vincitore esistono però solo come testo inglese negli `aria-label`
  ("Game 2 of 3, you 0, opponent 1", "You are on the draw", "Winner: …") e la pila non indica il
  controllore.
- **Termini di endstep.cc:** vietati strumenti che rivelano informazioni nascoste o danno un
  vantaggio sleale.

**Decisione.**
1. **Fonte primaria: eventi del protocollo**, letti da uno script `world: 'MAIN'` che avvolge
   `WebSocket` (Proxy sul costruttore, nessun payload alterato) **solo** per i socket `/play/` e
   **solo** in ricezione; ogni messaggio passa da una proiezione a lista bianca in TypeScript puro
   (`projectFrame`, nessuna dipendenza: script di ~3 KB) e solo i fatti pubblici raggiungono il
   content script isolato (`postMessage` verso la propria origine), dove sono rivalidati con schemi
   Zod `strictObject`. Messaggi grezzi, credenziali e ticket non escono mai dallo script;
   `protocolVersion` diverso da quello del contratto ⇒ il listener si rimuove e il tracking si
   spegne in silenzio (una sola riga diagnostica, nessun output in console).
2. **DOM solo per ciò che non è nel flusso:** presenza della partita e posto del giocatore
   (`[data-board-view="own"][data-board-seat]`), con un unico `MutationObserver` limitato a
   `game-root` (mai `document.body`), raggruppato con `requestAnimationFrame`, nessun polling.
3. **Dominio:** gli eventi diventano `MatchObservation` (`MatchSession`, `packages/shared`), solo
   carte avversarie in zone pubbliche (campo di battaglia, pila, cimitero, esilio).
4. Overlay invariato in Shadow DOM; degradazione silenziosa se manca un nodo opzionale.

**Alternativa scartata (per ora):** solo DOM. Nessuno script nel mondo della pagina, ma dipende da
testi inglesi e non attribuisce gli istanti/stregonerie avversari in pila.

**Conseguenze.** Contratto versionato su `protocolVersion` e sui ganci DOM; canary da estendere
alla presenza dei ganci; fixture rinnovate a ogni cambio di protocollo.
