# ADR-0014 — Telemetria anonima solo con opt-in, conservazione 12 mesi

**Stato:** accettata · 2026-12-13 · sostituisce l'opt-out di ADR-0003

**Contesto.** Le statistiche anonime sulle sidate partivano attive (opt-out). Le linee guida EDPB
2/2023 sull'art. 5, par. 3 ePrivacy (art. 122 Codice privacy) leggono in modo ampio l'accesso alle
informazioni sul dispositivo: il consenso è la base più solida anche per dati anonimi. La tabella
`sideboard_events` non aveva limiti di conservazione.

**Decisione.**
- Opt-in esplicito: nuova chiave `telemetry.optIn.v1` (default `false`); la vecchia
  `telemetry.optOut.v1` non viene più letta, quindi nessun aggiornamento attiva nessuno. Il
  consenso è verificato prima di ogni chiamata di rete e fallisce chiuso. Su Firefox il popup
  chiede anche il permesso `technicalAndInteraction` dentro il clic; rifiutato ⇒ resta spento.
- Conservazione: `purge_expired_sideboard_events()` (pg_cron, ogni notte) elimina le righe con
  settimana ISO più vecchia di 12 mesi (la tabella non ha timestamp per scelta).
- Privacy policy (5 lingue): base giuridica consenso (art. 6.1.a GDPR + art. 122 Codice privacy),
  revoca con lo stesso interruttore, conservazione 12 mesi.

**Conseguenze.** Meno dati per i suggerimenti della community finché gli utenti non aderiscono;
schema della telemetria invariato.

**Invio (Step 5).** Gli eventi partono solo dopo che il giocatore ha confermato l'archetipo
avversario a fine match, uno per game deciso dal game 2, e solo se il mazzo ha un archetipo
indicato (campo facoltativo all'import). `sideIn`/`sideOut` sono il piano della guida del
giocatore per quel matchup (vuoti senza guida): il protocollo del client non espone il sideboard
reale. Schema e consenso invariati; verificato in E2E che senza opt-in non parte alcuna richiesta.

