# ADR-0032 — Carte rivelate dalla mano, carte viste nel Bo3, piano di sideboard tra i game

**Stato:** accettata · 2026-12-16 (implementata: `packages/shared/src/endstep/{protocol,tracker}.ts`,
`apps/extension/src/lib/overlay/view-model.ts`, `entrypoints/endstep.content/OverlayApp.tsx`,
`packages/ui/src/overlay/{Overlay.tsx,types.ts,i18n/*}`)

**Contesto.** Alcuni Bo3 Premodern giocati dal vivo hanno mostrato quattro problemi:
1. Una carta rivelata dalla mano dell'avversario non entrava in «Carte viste». Per esempio
   `City of Brass` dopo un nostro `Duress`, che il client mostra nel pannello «Revealed • 1».
2. Il `◆` sulle carte tipiche non spiegava cosa fosse.
3. Tra i game, contro un archetipo nuovo, non compariva alcun piano. Il giocatore non sapeva se i
   cambi venivano registrati, e i cambi tra il game 1 e il game 2 non erano visibili preparando il
   game 3.
4. Nel game 2 e nel game 3 non si distinguevano le carte viste in questo game da quelle viste
   solo nei game precedenti.

Fonti lette (sola lettura, nessun codice copiato):
- il bundle JavaScript pubblico del client (dicembre 2026);
- `mcouzinet/Endstep-Tracker` (commit `b977397`).

Cosa ne è emerso:
- **Pannello «Revealed»:** il client lo costruisce dagli eventi `CARD_REVEALED`, con le carte in
  `cardNames` e il proprietario in `playerIndex`/`playerName`. Il titolo è «`<playerName>`'s
  `<zona>`».
- **`ownerEcho`:** decide solo se annunciare di nuovo la rivelazione. Il riferimento lo ignora.
- **Selezione del sideboard:** il client la tiene in memoria finché il giocatore non conferma
  (`SIDEBOARD_SUBMIT`).
- **DOM dell'editor:** non ha identificativi stabili per carta. Su schermi stretti mostra una sola
  parte del mazzo per volta (Main o Sideboard).

**Decisione.**
1. **Rivelazioni.**
   - Le carte di un `CARD_REVEALED` (e di un `CARD_REVEALED_TO_HAND`) appartengono sempre a
     `playerIndex`, con o senza `ownerEcho`. Prima scartavamo ogni copia con `ownerEcho`: è
     plausibilmente proprio la copia che riceve chi lancia il Duress. Le rivelazioni del
     giocatore stesso restano escluse dal tracker.
   - Gli eventi di rivelazione (`CARD_REVEALED`, `CARD_REVEALED_TO_HAND`, `VALUE_CHOSEN`) sono
     esclusi dal controllo dei replay (ADR-0031). Il loro numero di sequenza non è una posizione
     nel game: preso alla lettera potrebbe scartarli, o far scartare tutti gli eventi successivi
     del game. Una ripetizione non costa nulla, perché le carte viste sono un insieme.
   - La carta compare in corsivo attenuato finché non viene giocata, ed entra nella stima
     dell'archetipo.
   - `VALUE_CHOSEN` (una carta nominata, per esempio con Cabal Therapy) non è una carta del mazzo
     avversario.
   - Nessun ripiego sul DOM: le tessere del pannello non dicono di chi è la carta, e
     un'attribuzione a caso sporcherebbe la stima.
2. **`◆`.**
   - Il segno ha un nome accessibile e un tooltip nativo: il browser lo disegna fuori dalla riga,
     che taglia il contenuto in eccesso.
   - Sotto l'elenco compare una riga di legenda («◆ Carta tipica di {archetipo}, l'archetipo
     probabile»), così il significato arriva anche a tastiera e touch.
     *Rimossa dall'ADR-0038: meno rumore in partita.*
   - Il testo è tradotto in tutte e 5 le lingue.
3. **Piano tra i game.**
   - Il pannello «Piano di sideboard» compare sempre tra i game, appena l'archetipo è noto (scelto
     dal giocatore, o stimato con fiducia sufficiente).
   - Mostra, in quest'ordine:
     - i cambi di **questo match**: il mazzo scelto per l'ultimo game, confrontato con quello del
       game 1 (per esempio i cambi del game 2 mentre si prepara il game 3);
     - la guida scritta;
     - gli ultimi cambi delle partite passate (ADR-0030).
   - Senza guida né cambi passati dice «Ancora nessun piano salvato contro {archetipo}: i cambi
     fatti qui vengono salvati in automatico».
   - L'anteprima dei cambi compare **appena il giocatore conferma** nel client, e si aggiorna se
     ritira e conferma di nuovo. Se tiene il mazzo così com'è, il pannello lo dice.
   - Durante il game 2 e il game 3 il pannello compare solo se ha qualcosa da mostrare.
   - Se la lettura dei piani fallisce, il pannello non compare: meglio nulla che un falso «nessun
     piano».
4. **Carte viste nel Bo3.**
   - L'elenco resta cumulativo su tutto il match, quindi la stima e le minacce note restano nel
     game 2 e nel game 3.
   - Il game corrente è quello in corso, o quello appena giocato mentre si è tra i game.
   - Le carte viste solo nei game precedenti sono attenuate, con un'etichetta dei game in cui sono
     comparse (`G1`, `G1·G2`). Agli screen reader lo stesso arriva a parole.
   - L'ordine resta quello di prima vista, così le righe non saltano.

**Alternative scartate.**
- **Anteprima dal vivo mentre il giocatore sposta le carte, letta dal DOM dell'editor:**
  - nessun identificativo stabile per carta;
  - il layout dipende dalla vista scelta;
  - su schermi stretti si vede una parte del mazzo per volta.

  Il canary non potrebbe garantirla. La conferma è l'unico segnale affidabile.
- **Tooltip disegnato da noi:** verrebbe tagliato dalla riga e dalla colonna scorrevole.
- **Separare le carte del game corrente in un secondo elenco:** le righe salterebbero da un elenco
  all'altro a ogni carta rivista.

**Privacy.** Nessun dato nuovo, nessuna richiesta nuova, telemetria invariata. Le carte rivelate
erano già pubbliche per il giocatore e restano sul dispositivo come le altre carte viste.

**Conseguenze.**
- **Forma non catturata:** la forma dell'evento di rivelazione resta dedotta dal client e dal
  riferimento, non da una nostra cattura. Una sessione reale con Duress deve confermarla.
- **Overlay tra i game:** un pannello in più compare sempre tra i game (compatto, si chiude con un
  clic).
- **Budget:** lo script in partita passa da 109,0 a 110,3 KB, oltre il tetto di 110 KB per file.
  Il motivo sono i testi nei cinque dizionari, il pannello e le etichette. Il budget sale a 112 KB
  per file e a 285 KB in totale (`tools/quality/src/budgets.ts`). Il totale misurato è 281,6 KB su
  Firefox.
