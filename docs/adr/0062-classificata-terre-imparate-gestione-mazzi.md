# ADR-0062 — Classificata o amichevole, terre imparate in partita, gestione dei mazzi

**Stato:** accettata · 2026-12-22 (`packages/shared/src/endstep/{contract,protocol,bridge,tracker,match-details-projection}.ts`,
`packages/shared/src/domain/{land-types,deck-analytics,history,match-session}.ts`,
`apps/extension/src/lib/decks/deck-management.ts`, `apps/extension/src/lib/overlay/view-model.ts`,
dashboard e overlay). Estende ADR-0016, ADR-0058, ADR-0060 e ADR-0061. Contratto `2026.12.22.3`.

**Contesto.** Ultime voci del confronto con un tracker open source dello stesso client che non
toccano il modello di privacy: filtro classificata/amichevole, probabilità di pescare una terra,
vittorie per terre nella mano iniziale, gestione base dei mazzi. Quel tracker sa quali carte sono
terre chiedendo i tipi a Scryfall: per noi sarebbe una nuova richiesta a terzi (e una modifica della
privacy policy), esclusa.

**Decisione.**
1. **Classificata:** dei dettagli del match si legge solo il booleano `ranked` (mai i rating accanto)
   ⇒ `match-setup.ranked` ⇒ `Match.ranked` (assente = sconosciuto). Filtro "Modalità" nello storico,
   attivo solo quando almeno un match lo dice; un match sconosciuto non è in nessuno dei due.
2. **Terre imparate in partita:** il client dà a ogni carta che mostra al giocatore i suoi tipi. Nella
   pagina, per le sole carte PROPRIE, la proiezione aggiunge `land: sì/no` (nessun altro campo). Il
   background tiene nome → terra in `chrome.storage.local` (`cards.land-types.v1`, max 3000 nomi, mai
   in sync, backup, diagnostica o telemetria). Una carta vista una volta come terra resta terra (MDFC
   giocata dal lato terra); le base non servono. Mai una stima:
   - **Deep Dive:** vittorie per terre nella mano tenuta (0–1 / 2 / 3 / 4+); una mano conta solo se
     ogni sua carta è nota, quindi il grafico si riempie giocando, anche per le partite già salvate.
   - **Overlay:** "Terra alla prossima pescata: N%" solo con le probabilità di pescata e solo se ogni
     carta rimasta nel grimorio è nota ("~" come le altre quando l'ordine è in parte noto).
3. **Gestione mazzi** (dashboard, richieste validate nel background):
   - formato del mazzo: solo il mazzo, le partite tengono il loro;
   - unione: tutte le partite passano al mazzo tenuto (scelta del giocatore, senza la revisione del
     mazzo unito), le guide di sideboard passano dove il mazzo tenuto non ne ha, poi il mazzo unito si
     elimina come con "Elimina" (un mazzo sincronizzato dal client si comporta come oggi dopo
     l'eliminazione);
   - assegnazione in blocco: con il filtro "Nessun mazzo", tutte le partite elencate a un mazzo; mai
     una partita che ne ha già uno.

**Conseguenze.** Nessuna nuova richiesta di rete; telemetria invariata; nessun nome utente, rating o
id di endstep. Nuovi dati locali: `Match.ranked` e la memoria delle terre (riga in
`privacy-by-design.md`). Budget JS dell'estensione 321 → 324 KB (decisione del titolare); il CSS resta
sotto il tetto riusando classi esistenti. Le probabilità di terra compaiono solo dopo che il giocatore
ha visto (in questa o in partite precedenti) ogni carta rimasta nel grimorio: con mazzi nuovi
arrivano dopo qualche partita. Da confermare dal vivo che gli stati del client portino `types` per le
carte proprie (letto dal bundle il 2026-12-15 per i token, non nelle nostre catture anonimizzate).
