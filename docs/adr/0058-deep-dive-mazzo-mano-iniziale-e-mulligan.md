# ADR-0058 — Deep dive del mazzo: mano iniziale, mulligan e carte in mano

**Stato:** accettata · 2026-12-19 (implementata, non ancora rilasciata:
`packages/shared/src/endstep/opening-hand.ts`, `domain/deck-analytics.ts`,
`apps/extension/src/entrypoints/dashboard/DeckDeepDive.tsx`)

**Contesto.** Il dettaglio del mazzo voleva statistiche per carta alla 17Lands (GIH WR, OH WR, GNS WR,
IWD), win rate di mano / di pesca e per numero di mulligan, con campione e intervallo di confidenza.
Lo storico salvava solo `ownCardsSeen`: le proprie carte viste fuori dal grimorio dal primo stato
della partita, quindi anche le carte di una mano mandata a mulligan, quelle rimesse in fondo e quelle
cercate sul campo. Mano iniziale e mulligan non erano salvati. Riferimento: Endstep Tracker (MIT,
pubblico) conta una carta una volta per partita, definisce la mano iniziale dopo il fondo del London
mulligan e confronta "non pescata" con il mazzo della partita giocata.

**Decisione.**
1. **Protocollo** (allow-list, solo numeri): `HAND_KEPT.amount` → `hand-kept.handSize`;
   `HAND_SETTLED {amount, mulligans}` → nuovo messaggio `hand-settled`. Validati anche dal bridge.
2. **Cattura** (`OpeningHandCapture`, deterministica, fail closed): H₀ = id della mano al momento del
   keep; la mano iniziale è H₀ ∩ carte proprie fuori dal grimorio nel primo stato successivo in cui
   sono esattamente `amount` (le carte in fondo tornano nel grimorio, una pescata ha un id nuovo, una
   terra già giocata conta). Senza H₀ (pagina arrivata dopo il keep) nulla viene registrato. "In mano" =
   ogni carta propria vista nella mano da lì in poi. Mulligan = conteggio del client.
3. **Schema** `Game`: `openingHand`, `mulligans`, `ownCardsInHand`, tutti opzionali e locali come
   `ownCardsSeen` (mai in telemetria, diagnostica o segnalazioni). Nessuna migrazione Dexie (campi non
   indicizzati). Una versione precedente con la sync scarta le righe più nuove senza errore.
4. **Statistiche**: unità = partita; pareggi fuori dal win rate; intervallo di Wilson 95%, Δ con
   intervallo di Newcombe, Δ solo da 10 partite per lato; righe sotto 10 partite attenuate. Le partite
   vecchie (solo `ownCardsSeen`) restano fuori dalla tabella per carta salvo scelta esplicita.
5. **UI**: il deep dive sostituisce il riquadro di mano / di pesca e le barre per archetipo del dettaglio
   del mazzo (stessi dati, con n e intervallo); i matchup funzionano anche con i soli risultati di match.

**Conseguenze.** Privacy invariata (dati propri, sul dispositivo; la policy già copre lo storico
partite). Budget: +0,65 KB nello script in partita, +6,6 KB totali; limiti alzati a 115 KB per file e
315 KB in totale (`tools/quality/src/budgets.ts`, decisione del titolare). Da verificare dal vivo: mano iniziale on the play con
mulligan e terra giocata prima di uno stato; Commander (mulligan gratuito: il gruppo "mano da N" usa la
mano registrata, non 7 − mulligan).
