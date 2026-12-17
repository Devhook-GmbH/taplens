# ADR-0050 — Sideboard: risposta accoppiata al prompt aperto, diagnostica per game

**Stato:** accettata · 2026-12-17 (`packages/shared/src/endstep/tracker.ts`,
`apps/extension/src/lib/tracking/endstep-tracking.ts`). Estende ADR-0025 e ADR-0047.

**Contesto.** Primo log reale di un Bo3 con sideboard: `sideboard.answer` 3 s prima di
`sideboard.prompt`, nessun `sideboard.recorded`, nessun match salvato. Confronto con il tracker di
riferimento (`mcouzinet/Endstep-Tracker`, MIT, letto e non copiato): la forma dei frame coincide
(prompt `CHOOSE_CARDS`/`contextType: sideboard` nello stato completo o nel `pendingAction` di un
`GAME_DELTA`; risposta `GAME_ACTION` con `payload.type` `SIDEBOARD_SUBMIT`/`DECLINE` e
`orderedCards`), ma il riferimento accoppia la risposta al `pendingAction` **dello stato corrente**,
mentre noi all'ultimo prompt visto, che restava aperto per sempre. Due difetti nostri:
- `DECLINE` è anche la risposta a scelte di gioco: la diagnostica registrava come "answer" ogni
  `DECLINE` in uscita, e con un passo registrato una volta sola per match la vera risposta, pochi
  secondi dopo il prompt, non compariva più. Il log riportato è compatibile con questo.
- Un prompt la cui risposta non era stata vista restava aperto nel game successivo: un `DECLINE` di
  gioco sarebbe stato letto come "mazzo invariato".

**Decisione.**
1. Il prompt si chiude quando inizia il game successivo (`game-started`).
2. Diagnostica per game: `sideboard.prompt` e `sideboard.answer` con il numero del game che il prompt
   prepara; una risposta senza prompt aperto è `sideboard.unpaired-submit` (un prompt perso: è il
   difetto da cercare) o `sideboard.unpaired-decline` (di solito una scelta di gioco). Nessuna carta,
   nessun mazzo nel log.
3. `sideboard.recorded game N` resta quando il game N è in corso con le sue modifiche.
4. **Game 2 con la lista del game 1** (aggiunta 2026-12-17, Bo3 reale Premodern: il game 2 mostrava
   la lista pre-sideboard, il game 3 quella giusta). Tra i game lo stato del client resta `ACTIVE`
   con l'ultimo turno del game 1 e il flag `sideboarding: true`, e il punteggio può già nominare il
   game 2: lo leggevamo come un game 2 già in corso, la sessione contava 2 game, il prompt veniva
   attribuito al game 2 (la lista del game 1 salvata come lista del game 2) e la risposta al game 3.
   Ora uno stato con `sideboarding: true` non è mai un game attivo, e il prompt conta solo i game
   finiti (mai uno in corso). Content script di gioco +12 B (115 677 / 115 712 B).

**Da confermare.** Nessuna cattura reale di un ciclo di sideboard esiste ancora: il prossimo Bo3 reale
dirà, con i nuovi passi, se il prompt arriva prima della risposta (`answer game 2`) o va perso
(`unpaired-submit`).

**Conseguenze.** Nessun cambio a protocollo, bridge, schemi o telemetria. Content script di gioco
+54 B gzip (115 665 / 115 712 B); JS totale dell'estensione portato da 303 a 304 KB (decisione
del proprietario: 21 B oltre il limite precedente con i valori della CI).
