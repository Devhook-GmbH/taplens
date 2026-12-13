# ADR-0003 — Local-first e telemetria anonima a contratto

**Stato:** accettata · 2026-12-08

**Decisione.** Storico e statistiche restano in IndexedDB sul dispositivo. L'unico dato che esce di
default è la telemetria sulle sidate, definita da uno schema Zod `strictObject` (chiavi non previste
= rifiutate) senza identificativi e con granularità temporale settimanale; opt-out con un clic (sostituito dall'opt-in esplicito, ADR-0014).
Lo stesso schema valida l'ingest nella Edge Function (Deno) — un contratto, due runtime.

**Conseguenze.** Nessun account obbligatorio; i suggerimenti della community usano solo aggregati
(niente piano Pro: ADR-0013). Ogni
modifica allo schema richiede review privacy e aggiornamento della privacy policy.
