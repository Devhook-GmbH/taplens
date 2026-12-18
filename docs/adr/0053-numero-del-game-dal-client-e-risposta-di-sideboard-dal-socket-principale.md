# ADR-0053 — Numero del game dal client, risposta di sideboard dal socket principale

**Stato:** accettata · 2026-12-18 (`packages/shared/src/endstep/{tracker,protocol,contract}.ts`,
`packages/shared/src/domain/match-session.ts`, `apps/extension/src/lib/tap/websocket-tap.ts`).
Estende ADR-0025, ADR-0031 e ADR-0050.

**Contesto.** Due segnalazioni dal vivo su 0.5.0: in un Bo3 Pauper il game 2 mostrava ancora la lista
del game 1 senza modifiche di sideboard; in un altro Bo3, con il game 1 concesso subito, l'overlay
diceva "Game 1" durante il game 2. Letto il bundle pubblico del client (2026-12-18, solo lettura):
- Il client ha due socket: quello principale (`/ws`) e uno diretto per partita (`/play/<id>/ws`), l'unico
  che leggiamo. Le azioni `CONCEDE`, `CONCEDE_MATCH`, `SIDEBOARD_SUBMIT` e `SIDEBOARD_WITHDRAW` non
  passano **mai** dal socket diretto, sempre da quello principale. La risposta di sideboard quindi non
  ci arrivava mai: il game 2 restava sulla lista del game 1. Il game 3 sembrava giusto solo perché il
  suo prompt elenca il mazzo del game 2 (ADR-0050).
- `orderedCards` sono posizioni crescenti in `cardOptions`, come già assunto.
- Il client numera i game con `matchScore.gameNumber`, e la schermata di sideboard calcola il prossimo
  game come `(gamesPlayed ?? vittorie totali) + 1`. Noi contavamo i `GAME_STARTED` visti. Il
  `GAME_STARTED` del game 1 arriva prima che il socket diretto sia collegato (assente nella cattura
  reale del 2026-12-13), e un game senza turni (concessione al mulligan) non si apre mai: il game 2
  diventava il nostro game 1, senza modifiche di sideboard mostrate.

**Decisione.**
1. Del socket principale si legge solo l'uscita, con lo stesso filtro di allow-list della risposta di
   sideboard (posizioni, nient'altro); i suoi messaggi in arrivo non si ascoltano mai.
2. Il punteggio porta `gamesPlayed` (fallback: vittorie totali, come il client). Un game che inizia
   prende il numero del client (`max(gameNumber, gamesPlayed + 1)`, 1 dopo un match finito); un
   `GAME_STARTED` del game già aperto da uno stato è lo stesso game (aggiorna solo chi inizia), mai un
   game in più. Il prompt conta i game finiti con lo stesso numero.
3. Il prompt di sideboard resta aperto fino all'inizio del game successivo (`GAME_STARTED` o il primo
   turno): una risposta ritirata e reinviata sostituisce la prima.

**Conseguenze.** Una partita salvata può iniziare dal game 2 (game 1 mai visto): lo schema lo ammette
già (numeri 1–5), il risultato del match resta quello del punteggio del client. Nessun cambio a
telemetria o privacy: dal socket principale passano al content script solo posizioni di carte.
Da confermare con un Bo3 reale: `sideboard.answer game 2` → `sideboard.recorded game 2`.
