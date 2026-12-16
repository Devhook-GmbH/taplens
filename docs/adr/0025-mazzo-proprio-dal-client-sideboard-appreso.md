# ADR-0025 — Mazzo proprio dal client di gioco, formato affidabile, sideboard appreso

**Stato:** accettata · 2026-12-15 (punto 5 modificato da ADR-0030; implementata: `packages/shared/src/endstep/{protocol,match-details-projection,tracker}.ts`,
`domain/{client-deck,sideboard-learning}.ts`, `metagame/{classifier,format-detection,live-scope}.ts`,
`apps/extension/src/lib/tap/fetch-tap.ts`, `lib/decks/client-deck-service.ts`, overlay in `packages/ui`)

**Contesto.** Una partita reale (Pauper, Bo3, tra gara 1 e gara 2) ha mostrato cinque lacune:
colonna sinistra bloccata su "Nessun mazzo selezionato"; formato mai rilevato (Premodern incluso);
avversario Azorius Ephemerate stimato "Dimir Terror 22 %" con un archetipo Modern ("Goryo's
Vengeance 13 %") nella lista; carte come pillole che vanno a capo; nessun piano di sideboard senza una
guida scritta a mano. Riferimento studiato in sola lettura: un tracker open source (MIT) dello stesso
client, che mappa le forme usate qui sotto. Nessun codice copiato.

**Decisione.**
1. **Cosa si legge in più (tutto del giocatore stesso, mai dell'avversario).** Nello script
   `world: 'MAIN'`, accanto al tap WebSocket di ADR-0015:
   - `fetch` avvolto in sola lettura: solo risposte `GET` same-origin di `/api/matches/{uuid}` e
     `/api/decks/{uuid}` (`API_CONTRACT`), lette da un `clone()` dopo che la pagina ha fatto la sua
     richiesta. Dai dettagli del match: solo `formatId`/`format` (come nostro nome di formato) e
     `myDeck` (il mazzo principale registrato dal giocatore). Mai partecipanti, rating, id, né
     l'impronta di stato del server (copre la mano nascosta dell'avversario). Dal mazzo salvato: la
     proiezione di ADR-0022, che così si accende (`formatId` prima di `format`, liste di nomi).
   - `MATCH_STATUS` (senza `protocolVersion`: non disattiva mai il tracking) e `formatId` negli stati.
     `format` sul client è il tipo di gioco ("constructed"): ignorato.
   - Il prompt di sideboard (`pendingAction` `CHOOSE_CARDS`, `contextType: 'sideboard'`, anche nei
     `GAME_DELTA`, che si analizzano solo se contengono quel marcatore): nomi in ordine e `mainCount`.
   - **Prima eccezione all'"solo in ricezione"**: in uscita, sul solo socket di gioco, *dopo* che la
     `send` nativa ha inviato il frame intatto, si legge solo la risposta del giocatore al prompt
     (`SIDEBOARD_SUBMIT.orderedCards` = posizioni, oppure `DECLINE`). Ogni altro frame in uscita è
     scartato da un test di pattern, senza parsing.
   Forme mappate dal tracker di riferimento, non ancora da una nostra cattura: il canary e una
   sessione reale devono confermarle (skill `endstep-contract`). Contratto `2026.12.15.1`.
2. **Mazzo proprio.** Priorità: lista mostrata dal client (registrata, o dal prompt; in gara 2+ quella
   inviata col sideboard) → mazzo scelto nel popup → mazzo salvato riconosciuto dalle carte viste
   (sovrapposizione pesata, ADR-0019, senza salvare nulla) → elenco delle carte pescate e giocate.
   La lista del client è riconciliata in background (`reconcileClientDeck`): stessa lista (base o
   revisione) = quel mazzo; mazzo rilevato parziale contenuto = completato; vicino (≤ 15 copie,
   ≥ 75 % in comune) = revisione `+X / −Y` resa corrente; altrimenti nuovo mazzo `synced`. Badge
   overlay: Exact / Rev +X/−Y / Synced. Il match resta collegato a quel mazzo; con la lista inviata
   le probabilità di pescata esatte valgono anche in gara 2 e 3.
3. **Formato e archetipi.** Ordine: client → formato del mazzo → dimensione → legalità con
   spareggio per archetipo → "solo comuni" (≥ 4 carte note tutte legali in Pauper ⇒ Pauper).
   Con formato stabilito si stimano **solo** i suoi archetipi; altrimenti solo i formati che la
   legalità consente ancora (mai "tutti" se evitabile); tra più formati un archetipo il cui formato
   non ammette una carta vista è escluso. Catalogo: Azorius e Jeskai Ephemerate in Pauper; cantrip
   generiche ≤ 0,25 e staple ≤ 0,35 in ogni formato. Stime sotto l'1 % non mostrate (tranne la prima).
4. **Overlay.** Una carta per riga (26 px) in entrambe le colonne: rimaste/totali, nome, % prossima
   pescata con barra proporzionale; righe esaurite al loro posto e attenuate con il colore
   `ink-400` (non con `opacity`, che farebbe fallire il contrasto WCAG di axe). Contatore libreria
   (`47/60`). Avversario: copie, nome, segno sulle carte tipiche dell'archetipo stimato.
5. **Sideboard tra le gare** (sostituito da ADR-0030: chiave stretta, ultima scelta). Pannello OUT / IN: la guida salvata per (mazzo, archetipo) e/o "i tuoi
   ultimi cambi" (`learnSideboardPlan`): i cambi fatti in almeno metà delle ultime 5 partite
   registrate con quel mazzo (o la sua famiglia: stesso archetipo) contro quell'archetipo
   (confermato, o stimato con fiducia ≥ 0,5). I cambi reali di ogni gara vengono registrati in
   `games[n].sideboardPlan`.

**Privacy.** Solo dati del giocatore stesso, che il client già gli mostra; restano sul dispositivo
(IndexedDB; con l'account facoltativo, nel proprio account). Nessun cambio alla telemetria: gli
eventi anonimi continuano a usare il piano della guida, non i cambi reali (cambiarlo richiede la
revisione privacy di `.claude/rules/privacy-gdpr-legal.md`).

**Conseguenze.** Script `MAIN` da 2,8 a 5,0 KB gzip; JS dell'estensione 271,9 KB (budget 268 → 276
KB, `tools/quality`). Se il client cambia percorsi o forme, la proiezione non restituisce nulla e si
torna al comportamento precedente (popup, riconoscimento, carte viste), senza errori in pagina.
