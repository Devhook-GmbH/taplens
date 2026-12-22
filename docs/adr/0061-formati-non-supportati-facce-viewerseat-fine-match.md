# ADR-0061 — Formati non supportati, carte bifronti, `viewerSeat` e fine match senza punteggio

**Stato:** accettata · 2026-12-22 (`packages/shared/src/metagame/format-detection.ts`,
`packages/shared/src/domain/match-session.ts`, `packages/shared/src/endstep/{contract,protocol,bridge,tracker,match-details-projection}.ts`,
`apps/extension/src/lib/decks/match-enrichment.ts`). Estende ADR-0019, ADR-0024, ADR-0031 e ADR-0060.
Contratto `2026.12.22.2`.

**Contesto.** Seguito del confronto con un tracker open source dello stesso client (ADR-0060): restano
quattro difetti di integrità che non toccano la privacy.
1. `pdh` diventava Pauper (un mazzo da 100 classificato contro il Pauper da 60); EDH, cEDH e Duel
   Commander diventavano tutti `commander`, il cui metagame è quello di Duel Commander (l'unico
   Commander che il client pubblica: `/api/metagame/v1/formats`, 2026-12-22); Canadian Highlander,
   che il client nomina, diventava Commander per la dimensione del mazzo (100 carte).
2. Una carta bifronte che si trasforma tiene il proprio id di istanza ma mostra l'altra faccia:
   contava come seconda carta avversaria, mancava le firme di archetipo (facce frontali) e contava due
   volte tra le carte proprie.
3. Lo spettatore si riconosceva da chiavi ipotizzate (ADR-0024) o dalle mani tutte nascoste. Il
   client manda il posto dello spettatore nel frame di stato stesso (`viewerSeat`).
4. Un Bo1 i cui stati non portano punteggio aspettava un secondo game (2 vittorie di default); una
   partita sparita dal server (`GAME_GONE`) restava aperta fino all'uscita dalla pagina.

**Decisione.**
1. **Formati:** EDH, cEDH, PDH/Pauper Commander, Oathbreaker e (Canadian) Highlander ⇒ `other`, con
   fonte `protocol`: né la dimensione del mazzo in partita né i passi mazzo/legalità del background
   lo sostituiscono. Duel Commander (anche l'id `duel-commander`) resta `commander`; "Commander" da solo
   resta `commander` (ambiguo, nessuna prova che il client lo usi per il multiplayer).
2. **Facce:** il tracker ricorda, per game, il nome con cui ogni istanza (id) è stata vista per prima
   (carte avversarie e proprie, rivelazioni comprese) e lo conserva. Una carta vista solo sul retro
   resta col nome del retro (limite noto).
3. **`viewerSeat`** (frame `GAME_STATE`/`GAME_OVER`, accanto a `type` e `payload`): un posto ⇒ il
   tracker usa quel posto (vince su quello della pagina) e l'inferenza delle mani nascoste non si
   applica; un numero negativo ⇒ spettatore (`reason: 'seat'`). Assente: le prove di prima. Passa il
   bridge solo l'indice del posto.
4. **Fine match:** `GAME_OVER` (ultimo stato del match: nella nostra cattura Bo3 è uno solo, dopo il
   punteggio decisivo) e `GAME_GONE` (letto dal solo tipo, prima del controllo di versione, così non
   può mai disattivare il tracking) chiudono il match con la regola dell'uscita: i game decisi restano,
   senza nessuno si scarta. I dettagli del match danno `gamesPerMatch`: un Bo1 finisce col suo game; il
   conteggio del client, quando arriva, vince.

**Conseguenze.** Nessun dato nuovo salvato o inviato; telemetria invariata. Bridge: `viewer`,
`match-ended`, `match-setup` (solo numeri e motivi enumerati). `viewerSeat` e `GAME_GONE` vengono dal
tracker open source, non dalle nostre catture (anonimizzate senza `viewerSeat`): da confermare dal vivo,
come l'assenza di `GAME_GONE` tra i game di un Bo3. I match già salvati con formato sbagliato o carte
doppie non vengono corretti. Il flag classificata/non classificata (`ranked` nei dettagli del match) è
rimandato: con il filtro in dashboard supererebbe il budget appena alzato (ADR-0060).
