# Roadmap (dopo le fondamenta)

1. ✅ **Adapter endstep.cc** (ADR-0015): eventi del protocollo `/play/` a lista bianca + ganci DOM
   semantici (`GAME_SELECTORS`, `PROTOCOL_CONTRACT`); fixture anonimizzate.
2. ✅ Ciclo di vita del match (`MatchSession`): game 1–5, mano/pesca, concessione, salvataggio via
   `match:save`. Da fare: conferma rapida archetipo a fine match.
3. ✅ Import mazzo (lista testuale: endstep.cc, Arena, MTGO), mazzo attivo dal popup, collegato a
   ogni match salvato. Da fare: probabilità di pescata esatte — gli eventi del protocollo non
   nominano le carte pescate, serve uno specchio minimo della propria mano da `GAME_STATE` +
   patch `GAME_DELTA` (solo il proprio posto).
4. ✅ Dashboard (pagina dell'estensione, `dashboard.html`): filtri per mazzo/formato/esito, winrate
   per mazzo/formato/archetipo (barre accessibili + tabella), mano vs pesca, storico con dettaglio
   ed eliminazione confermata, backup JSON (export/import validato) ed export CSV; axe a zero
   violazioni. Da fare: conferma dell'archetipo avversario a fine match (oggi "Non confermato").
5. ✅ Guide di sideboard per mazzo × archetipo (dashboard: dentro/fuori/note, avvisi se il piano non
   torna col mazzo), mostrate nell'overlay dal game 2 e tra un game e l'altro per l'archetipo stimato
   (confidenza ≥ 50%); export PDF locale in due pagine (lista + guide, ADR-0036) con un writer PDF
   interno caricato on demand. ✅ Memoria di sideboard per matchup (mazzo × formato × archetipo),
   appresa dai cambi reali tra i game e mostrata tra i game con guida e note (ADR-0030/0032).
6. ✅ Conferma rapida dell'archetipo avversario a fine match (overlay: prime 3 stime + "Salta"),
   che alimenta i grafici; invio telemetria solo con opt-in esplicito (ADR-0014) → Edge Function
   `telemetry-ingest`. Da fare: vista aggregata/suggerimenti della community.
7. Account gratuito e facoltativo (ADR-0013): Supabase Auth, sync `synced_matches`, sidata consigliata.
   Nessun piano a pagamento. (Il box "come hai sidato l'ultima volta" è già nel
   punto 5, senza account.)
8. Catalogo archetipi: ✅ catalogo iniziale ampliato (30 archetipi: Pauper, Modern, Premodern,
   Legacy, Pioneer). Da fare: versione servita dal backend (sostituisce `lib/archetypes/seed.ts`).
9. Landing: pagina `/support`, iscrizione newsletter (double opt-in Resend), versioni EN delle pagine
   legali.
10. Pubblicazione anche su Edge Add-ons (`wxt submit` supporta `EDGE_*`).
