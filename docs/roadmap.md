# Roadmap (dopo le fondamenta)

1. **Mappatura selettori in-game** di endstep.cc con un account di test → `GAME_SELECTORS`
   (skill `endstep-contract`); il rilevatore oggi è volutamente passivo.
2. Ciclo di vita del match: creazione/chiusura `Match`, game 1–3, mano/pesca, salvataggio via
   `match:save`; conferma rapida archetipo a fine match.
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
