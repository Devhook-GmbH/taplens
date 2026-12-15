# ADR-0028 — Odds approssimate con ordine del grimorio in parte noto, carte rivelate dell'avversario

**Stato:** accettata · 2026-12-15 (modifica i punti 1 e 2 di ADR-0016)

**Contesto.** In partite Pauper dal vivo sono emersi tre problemi:
1. dopo uno scry, un surveil, una carta messa in fondo o una rivelazione, l'overlay toglieva le draw odds
   per il resto del game (ADR-0016, «spente» su `order-known`);
2. le carte che l'avversario rivelava da mano o grimorio (Duress, effetti di rivelazione) non
   comparivano tra le carte viste;
3. una board con Faerie Seer, Lórien Revealed, Contaminated Aquifer e Counterspell veniva stimata
   «Dimir Control 98 % · Dimir Faeries 2 %».

Il client di endstep.cc, letto nel suo bundle pubblico il 2026-12-15, mostra la forma di `CARD_REVEALED`.
Contiene `cardNames[]` (o `cardName`), `cardIds[]`, `toZone` = zona di provenienza e `playerIndex` = chi ha
rivelato le carte, cioè il loro proprietario. `ownerEcho` è un booleano: la copia dell'avviso destinata
al proprietario. Il client usa anche `CARD_REVEALED_TO_HAND`, con la stessa forma.

**Decisione.**
- **Odds sempre visibili, semplici.** La probabilità di una carta è sempre copie rimaste / carte nel
  grimorio (lista − carte proprie viste fuori, per id). Le posizioni non si tracciano più: le azioni
  manuali del simulatore rendono fragile ogni ricostruzione. Questo vale anche per le carte in fondo
  dopo il London mulligan, prima riconosciute confrontando le mani. Quando l'ordine è in parte noto, la
  vista è `approximate` per il resto del game (`orderPartlyKnown` nell'overlay). Succede con una carta
  rimessa nel grimorio dopo aver tenuto la mano (mulligan, scry, Brainstorm…) o con una carta propria
  rivelata e non ancora vista uscirne. Ogni riga mostra `~X%` e c'è una sola riga di stato («odds
  approssimate (~)»). `unavailable` resta per i casi in cui il grimorio non è dimostrabile: niente
  mazzo, lista diversa, game agganciato tardi, attesa. Il motivo `order-known` è stato rimosso.
- **Carte rivelate.** La proiezione nel mondo MAIN legge i nomi di `CARD_REVEALED` e `CARD_REVEALED_TO_HAND`
  per il seat `playerIndex`, al massimo 15 per evento (una busta del bridge porta al massimo 20 messaggi).
  Non li legge mai quando `ownerEcho` è vero. Le carte passano come `card-public` con `revealed: true`.
  Il tracker scarta le rivelazioni del giocatore stesso. Quelle dell'avversario entrano tra le carte viste
  della partita, e quindi nella stima dell'archetipo. Finché non vengono giocate sono marcate nell'overlay
  (corsivo attenuato, «rivelata» per le tecnologie assistive). In modalità spettatore non contano: lì
  restano solo le carte pubbliche.
- **Classificatore invariato.** La stima del punto 3 è corretta per i nomi di endstep.cc.
  - «Dimir Control» (9,2 % del Pauper) è la shell Faerie Seer / Spellstutter Sprite / Ninja of the Deep Hours / Snuff Out:
    Faerie Seer è nel 61 % delle sue liste.
  - «Dimir Faeries» (0,4 %) è una variante artefatti: Seat of the Synod 96 %, Refurbished Familiar 91 %,
    Faerie Seer 37 %.
  - Un naive Bayes semplice sui play rate (lo stesso di Endstep-Tracker) dà circa 99 %. Le carte comuni al
    formato sono già pesate meno (IDF, ADR-0019).

  `pauper-dimir-regression.test.ts`, su un estratto dei dati live, verifica che una sola carta firma
  sposti la stima in modo netto e che le sole carte comuni restino incerte.

**Termini di endstep.cc e privacy.** Si leggono solo carte che il client mostra già al giocatore, nel suo
log delle rivelazioni: nessuna informazione nascosta. Il contratto della telemetria non cambia: le carte
avversarie viste non ne fanno parte. Il dato resta tra le «carte avversarie viste» già descritte nella
privacy policy.

**Conseguenze.** Il bundle in gioco cresce di circa 0,5 KB gzip. Da verificare con una cattura dal vivo:
- un hand reveal (Duress / Thoughtseize);
- un «look at» privato (Gitaxian Probe);
- che `playerIndex` indichi sempre il proprietario.
