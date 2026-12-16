# ADR-0033 — Domanda di fine match: overlay che si apre, «Altro», stima come predefinita

**Stato:** accettata · 2026-12-16 (modifica il punto 4 di ADR-0030; implementata:
`packages/shared/src/schemas/other-archetype.ts`, `domain/telemetry-events.ts`,
`apps/extension/src/lib/decks/match-enrichment.ts`, `lib/tracking/endstep-tracking.ts`,
`entrypoints/endstep.content/OverlayApp.tsx`, `entrypoints/dashboard/{Dashboard,FilterBar}.tsx`,
`packages/ui/src/overlay/Overlay.tsx` e i dizionari)

**Contesto.** A fine match (riepilogo Vittoria/Sconfitta del client):
1. se il giocatore aveva ridotto l'overlay all'icona, la domanda «Contro chi hai giocato?» restava
   nascosta;
2. per un mazzo fuori meta non c'era una risposta giusta, solo archetipi del catalogo, e sceglierne
   uno sporcava statistiche e memoria di sideboard di quell'archetipo;
3. una domanda chiusa o ignorata lasciava la partita senza archetipo. La memoria di sideboard
   (ADR-0030) ripiegava su una stima ricalcolata a ogni lettura, e solo se la fiducia era ≥ 0,5.

**Decisione.**
1. **L'overlay si apre per chiedere.**
   - Quando la domanda è a schermo e l'overlay è ridotto, l'overlay si apre da solo. Non scrive la
     preferenza salvata (`overlay.collapsed.v1`) e non sposta il focus dalla pagina.
   - Quando la domanda è risolta (risposta, «Salta», scaduta per un nuovo match), l'overlay torna
     ridotto.
   - Se nel frattempo il giocatore apre o chiude l'overlay a mano, la sua scelta resta e viene
     salvata come sempre.
2. **«Altro» come ultima scelta.**
   - È sempre l'ultima opzione della domanda, prima di «Salta», tradotta nelle 5 lingue con un
     aiuto («Fuori meta o non in elenco»).
   - Salva l'id riservato `other` (`OTHER_ARCHETYPE_ID`). Gli id del catalogo sono
     `<formato>-<slug>`, quindi non c'è collisione possibile.
   - Una partita «Altro» non entra in nessun archetipo noto: né nelle statistiche, né nella memoria
     di sideboard, né nelle guide.
   - Non invia telemetria, anche con consenso attivo.
   - Nella dashboard compare come «Altro (fuori meta)».
3. **La stima migliore come predefinita.**
   - Quando il background salva la partita, se il giocatore non ha impostato un archetipo durante
     il match, la partita prende la stima migliore del classificatore sulle carte avversarie, nel
     formato del match.
   - Così una domanda chiusa, ignorata o con la scheda chiusa lascia comunque la partita, e i suoi
     cambi di sideboard, sotto quell'archetipo. La risposta del giocatore, quando arriva, la
     sostituisce.
   - Senza alcuna stima (nessuna carta nota) la partita resta senza archetipo.
   - La domanda ordina le scelte nello stesso formato, quindi la prima scelta proposta è la stessa
     stima salvata.
   - La telemetria parte ancora solo da una risposta esplicita (ADR-0014): una stima salvata da sola
     non viene mai inviata.

**Alternative scartate.**
- **Salvare la stima solo su «Salta»:** si perderebbe con la scheda chiusa o con una domanda
  ignorata. Il salvataggio della partita è l'unico momento sicuro.
- **Un campo separato «stimato / confermato»:** cambierebbe lo schema `Match`, rigido (`strictObject`).
  Una versione precedente dell'estensione rifiuterebbe le righe nuove nei backup e nella
  sincronizzazione. La telemetria resta comunque legata alla conferma esplicita.
- **«Altro» anche nella correzione in partita:** non richiesto. Lì resta la stima o un archetipo
  del catalogo.
- **Una soglia di fiducia per la predefinita:** contraddirebbe la richiesta di non lasciare mai la
  partita senza archetipo quando una stima esiste. Il giocatore corregge dalla domanda o dalla
  dashboard.

**Privacy.** Nessun dato nuovo né nuove richieste: tutto resta sul dispositivo. «Altro» e le stime
predefinite non producono telemetria. Il contratto di telemetria è invariato.

**Conseguenze.**
- Le nuove partite hanno quasi sempre un archetipo, quindi la voce «Non confermato» delle
  statistiche si svuota. Una stima a bassa fiducia vale come archetipo finché il giocatore non la
  corregge.
- Il ripiego di ADR-0030 (stima ≥ 0,5 per le partite senza archetipo) resta per le partite salvate
  prima di questa decisione.
