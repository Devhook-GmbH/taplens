# Roadmap (dopo le fondamenta)

1. ✅ **Adapter endstep.cc** (ADR-0015): eventi del protocollo `/play/` a lista bianca + ganci DOM
   semantici (`GAME_SELECTORS`, `PROTOCOL_CONTRACT`); fixture anonimizzate.
2. ✅ Ciclo di vita del match (`MatchSession`): game 1–5, mano/pesca, concessione, salvataggio via
   `match:save`. Da fare: conferma rapida archetipo a fine match.
3. Import mazzo (lista testuale) → libreria per le probabilità di pescata in tempo reale.
4. Statistiche avanzate nel popup/pagina opzioni (per mazzo, per archetipo, mano vs pesca).
5. Export PDF lista torneo + guida sideboard (generazione locale).
6. Invio telemetria (solo con opt-in esplicito, ADR-0014) → Edge Function `telemetry-ingest`; vista aggregata.
7. Account gratuito e facoltativo (ADR-0013): Supabase Auth, sync `synced_matches`, box pre-Game 2/3
   "come hai sidato l'ultima volta" + sidata consigliata. Nessun piano a pagamento.
8. Catalogo archetipi versionato servito dal backend (sostituisce `lib/archetypes/seed.ts`).
9. Landing: pagina `/support`, iscrizione newsletter (double opt-in Resend), versioni EN delle pagine
   legali.
10. Pubblicazione anche su Edge Add-ons (`wxt submit` supporta `EDGE_*`).
