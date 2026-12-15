# ADR-0016 — Draw odds esatte dalle proprie carte

**Stato:** accettata · 2026-12-14, punti 1 e 2 modificati da ADR-0028 (odds sempre visibili, fondo del mulligan non più tracciato) (implementata: `packages/shared/src/endstep/own-library.ts`,
`protocol.ts`, `apps/extension/src/lib/tracking`)

**Contesto.** Le probabilità di pescata (ipergeometrica, `domain/probability.ts`) erano spente: non
si sapeva se il flusso di gioco permettesse di ricostruire la mano del giocatore in modo
deterministico. Verifica su endstep.cc il 2026-12-13 (sessione guest contro il bot, autorizzata dal
titolare, mazzo di 60 carte noto, due game: uno con London mulligan a 6). Catture grezze tenute solo
in memoria del browser e cancellate; resta la fixture anonimizzata
`packages/shared/src/endstep/fixtures/game-stream-draw-odds.json`.

- Ogni cambio di zona è seguito da un `GAME_STATE` completo: la mano del giocatore arriva **per
  nome e con id di istanza stabile tra le zone**, `librarySize` e `handSize` sempre coerenti. La mano
  avversaria è sempre `"Hidden card"`.
- I `GAME_DELTA` toccano solo `state.phase/step/priorityPromptVersion/sequenceNumber`: nessuna mano.
- Il flusso **non** contiene la lista del mazzo né il contenuto del grimorio.
- Durante il pagamento di una magia (`PAY_MANA`) la carta non è in nessuna zona per un istante
  (noto + grimorio = 59).
- Mulligan: la carta rimessa (`Hand → Library`, senza nome né id) si identifica per differenza tra
  due mani; va in fondo al grimorio. `CARD_REVEALED` porta gli id delle carte rivelate.

**Decisione.** Ricostruzione della mano: **deterministica**. Le odds si attivano, ma solo quando sono
esatte; altrimenti l'overlay mostra il motivo e nessun numero.
1. Grimorio = lista del **mazzo attivo** scelto dall'utente − carte proprie viste fuori dal grimorio
   (mano, campo, cimitero, esilio, pila; per id, token e copie esclusi). Le carte in fondo dal
   mulligan restano nel grimorio ma escono dalle prossime pescate.
2. Spente (fail closed): senza mazzo attivo; dal game 2 (il sideboard non si vede); se la partita
   non è stata vista dalla mano iniziale; se il mazzo non corrisponde (totale o copie); se una carta
   entra nel grimorio a partita iniziata o viene rivelata e non ancora vista uscire; se una carta
   propria è coperta o senza nome; con una carta "in volo" e il grimorio cambiato nel frattempo.
3. Lato pagina passano solo: carte **proprie** (id, nome, zona) quando la mano è arrivata completa,
   `librarySize`/`handSize`, e segnali senza nomi (`hand-kept`, `library-touched`). Mai la mano
   avversaria, mai testo, nomi di giocatori o id di partita.

**Termini di endstep.cc.** Nessuna informazione nascosta all'utente: la sua mano è già sul suo
schermo e la lista è sua; nessun ordine del grimorio, nulla dell'avversario. È lo stesso calcolo che
il giocatore può fare a mano.

**Conseguenze.** Fixture da rinnovare a ogni cambio di protocollo; il canary resta sulla struttura
pubblica. Da verificare con una nuova cattura (non ancora vista dal vivo): rivelazione di una carta
non terra da Goblin Guide, effetti che rimettono carte nel grimorio a partita iniziata (oggi: odds
spente per il resto del game) e i nomi delle carte doppie (`A // B`) tra lista e server
(oggi: mismatch → nessuna odds).
