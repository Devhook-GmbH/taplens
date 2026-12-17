# ADR-0047 — Il piano di un matchup è il più recente; diagnostica del sideboard tra le gare

**Stato:** accettata · 2026-12-17 (implementata: `domain/{matchup-plans,sideboard-learning}.ts`,
`dashboard/GuidesPanel.tsx`, `lib/tap/bridge-listener.ts`, `lib/tracking/endstep-tracking.ts`)

**Contesto.** Segnalazione su 0.4.0: dopo aver fatto sideboard tra le gare su endstep.cc, "Piani di
matchup" resta vuoto, "Modifica un piano" mostra `+0 / −0`, e in gara 2 l'overlay mostra ancora la
lista di gara 1.
- La cattura esiste (ADR-0025, 0030, 0037): prompt `CHOOSE_CARDS`/`sideboard`, risposta
  `SIDEBOARD_SUBMIT`/`DECLINE`, swap salvati in `games[n].sideboardPlan`. Le forme coincidono con il
  tracker di riferimento (`mcouzinet/Endstep-Tracker`, commit `13a5cb6`, sola lettura, nessun codice
  copiato), ma **nessuna nostra cattura contiene ancora un ciclo di sideboard**: le due fixture reali
  non hanno prompt né risposta (il Bo3 è "concesso 0-2"). L'overlay con la lista di gara 1 in gara 2
  vuol dire che la risposta non è arrivata al tracker (o è arrivata senza prompt).
- Anche con la cattura riuscita, un matchup compare solo se la partita ha mazzo collegato, formato
  noto e archetipo avversario (scelto, confermato o stimato ≥ 0,5). Senza archetipo gli swap restano
  nella partita ma in nessun piano.
- Con una guida salvata, il piano mostrato era sempre la guida, anche se il giocatore aveva poi fatto
  sideboard diversamente.
- Il listener del bridge scartava un intero envelope se un solo messaggio non passava lo schema: un
  messaggio fuori contratto in uno stato completo si portava via il prompt di sideboard senza traccia.

**Decisione.**
1. **Vince il più recente.** `LearnedPlan.at` = fine della partita della scelta (per una partita in
   corso, il momento della scelta). `matchupPlan`/`showsLearned`: il sideboard reale più recente della
   guida (o senza guida) è il piano mostrato; altrimenti la guida. Le note restano quelle della guida,
   nulla viene sovrascritto: salvare dall'editor rende di nuovo la guida la più recente.
2. **Editor sempre sull'ultimo piano.** Tornando alla scheda (o dopo un salvataggio) l'editor ricarica
   il piano del matchup mostrato, salvo modifiche non salvate, che non vengono mai sostituite.
3. **Bridge per messaggio.** Se l'envelope fallisce, e l'envelope stesso è esatto (stessa sorgente,
   stessa versione, nessuna altra chiave), ogni messaggio è validato da solo: passano i validi, i
   rifiutati sono registrati per tipo (`tap.rejected`), mai il contenuto.
4. **Diagnostica locale.** Ogni passo del sideboard di una partita è registrato una volta nel log
   diagnostico locale, senza carte né mazzi: `sideboard.prompt`, `sideboard.answer`,
   `sideboard.recorded` (numero di gara). Una sola partita reale dice quale passo si rompe.

**Fuori da questa decisione.**
- **Telemetria:** continua a usare la guida salvata (`telemetryEventsFor`). Mandare gli swap reali
  contraddice "mai nella telemetria" (`docs/privacy-by-design.md`) e richiede revisione privacy e
  aggiornamento dell'informativa: decisione del titolare.
- **Avversario non identificato** (nomi personalizzati, Duel Commander): resta locale; i piani
  compaiono quando la partita ha un archetipo (ADR-0045/0046 in corso).

**Conseguenze.**
- Nessuna modifica a schema Dexie, chiavi di storage o dati salvati: i profili 0.4.0 non migrano.
- Aperto: catturare un Bo3 reale con sideboard (prompt + risposta) e aggiungerlo alle fixture
  (skill `endstep-contract`); finché manca, i log `sideboard.*` sono la verifica sul campo.
