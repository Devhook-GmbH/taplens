# ADR-0045 — Nomi di mazzo personalizzati per avversari non in elenco

**Stato:** accettata · 2026-12-17 (implementata: `packages/shared/src/domain/custom-archetypes.ts`,
`packages/shared/src/schemas/other-archetype.ts`, `apps/extension/src/entrypoints/background.ts`,
`apps/extension/src/entrypoints/endstep.content/OverlayApp.tsx`, `packages/ui/src/overlay/Overlay.tsx`)

**Contesto.** Per un mazzo fuori meta c'era solo "Altro" (ADR-0033): nessuna statistica, guida o
memoria di sideboard per quel matchup, e alla partita successiva lo stesso mazzo andava di nuovo in
"Altro". La telemetria deve restare a lista chiusa: mai testo libero scritto dal giocatore.

**Decisione.**
1. Nella domanda di fine match, sotto "Altro", un campo "Oppure dai un nome al mazzo" (max 60
   caratteri, normalizzato: NFKC, niente caratteri di controllo o invisibili, spazi compressi).
   Il formato è quello della partita salvata (può essere dedotto solo al salvataggio, dalle carte),
   altrimenti quello noto all'overlay.
2. Il background salva il nome in `chrome.storage.local` (`archetypes.custom.v1`, validato in
   lettura e scrittura, max 200 nomi). Un nome uguale (maiuscole e accenti a parte) a un archetipo
   del catalogo, o a un nome già salvato, nello stesso formato, è quell'archetipo: niente doppioni.
3. L'id è `custom:<formato>:<casuale>`: non contiene il testo scritto e non può collidere con un id del
   catalogo (`^[a-z0-9-]+$`). Il formato nell'id basta a filtrare per formato senza leggere la lista.
4. I nomi del formato compaiono nel selettore AVVERSARIO in partita e nel selettore di fine match;
   nella dashboard danno nome alle partite, alle statistiche e alle guide. Hanno guide e memoria di
   sideboard proprie (locali), a differenza di "Altro".
5. Telemetria: un id locale ("Altro" o `custom:`) da una qualsiasi delle due parti non genera eventi
   (`telemetryEventsFor`), e il client li rifiuta comunque prima della rete (`TelemetryClient`).
   Lo schema della telemetria non cambia.

**Conseguenze.** Il nome non esce mai dal dispositivo; con il sync dell'account una partita porta solo
l'id, quindi su un altro dispositivo il nome non è noto (resta l'id). Backup e sync della lista dei
nomi: da decidere. Lato server l'ingest accetta oggi qualsiasi stringa di 1–80 caratteri come id di
archetipo: restringerla alla forma degli id del catalogo è una difesa in più, ma cambia lo schema
della telemetria e richiede la revisione privacy.
