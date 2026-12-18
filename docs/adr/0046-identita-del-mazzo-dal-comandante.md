# ADR-0046 — Commander: il mazzo avversario si riconosce dal comandante

**Stato:** accettata · 2026-12-17 (implementata: `packages/shared/src/metagame/{endstep-metagame,classifier,catalogue}.ts`,
`packages/shared/src/endstep/{protocol,bridge,tracker}.ts`, `apps/extension/src/lib/metagame/endstep-metagame-sync.ts`,
`apps/extension/src/lib/tracking/endstep-tracking.ts`)

**Contesto.** In Duel Commander l'overlay vedeva il comandante avversario (es. Tasigur, the Golden
Fang) in "Carte viste" ma non stimava alcun archetipo. Il catalogo di Commander è il metagame live del
client (ADR-0026): la lista carte di un archetipo è il suo 99 — il comandante sta nella zona di comando
e non vi compare mai — e le sue carte più giocate sono fetchland, Command Tower e staple comuni a
tutti i mazzi. Il comandante da solo non corrispondeva quindi ad alcuna firma. La lista dei mazzi del
client nomina però il comandante (o la coppia di partner) in `keyCards`.

**Decisione.**
1. **Dati.** Nei formati Commander e Brawl, `keyCards` con 1–2 carte (mai terre base) sono i
   comandanti dell'archetipo: messi in testa alla firma con peso 1 e conservati nel campo opzionale
   `commanders` dell'archetipo. I formati constructed restano come prima.
2. **Cache.** Un formato Commander salvato senza comandanti viene riletto una volta, anche a parità di
   `derivationVersion`.
3. **Zona di comando.** Lo stato completo segnala i comandanti (`isCommander`): il messaggio `board`
   li nomina (max 4 per proprietario), il tracker conserva quelli dell'avversario per tutto il match
   e la domanda di fine match li riceve.
4. **Stima.** Con i comandanti noti e un catalogo che nomina i mazzi per comandante, i candidati sono
   solo gli archetipi con quei comandanti (esatti, altrimenti quelli che li contengono: un partner
   condiviso come Yoshimaru lascia decidere alle altre carte), senza classe "sconosciuto". Un
   comandante che nessun archetipo ha non dà stima: meglio nessuna che una dedotta dalle staple.
   Senza comandanti noti, o con un catalogo che non li ha (seed), il classificatore resta com'era.
5. **Comandante non in elenco.** La domanda di fine match propone il suo nome (una coppia per nomi
   brevi, "Kraum / Yoshimaru") come nome di mazzo personalizzato (ADR-0045).

**Compatibilità.** `CatalogueArchetypeSchema` è stretto: il catalogo pubblicato sul nostro sito non
deve contenere `commanders` finché un'estensione supportata lo precede, o la rifiuterebbe per intero.
Lo scrive solo l'estensione, nella propria cache locale. `isCommander` è dedotto come gli altri campi
dell'ADR-0031: una cattura reale di Duel Commander deve confermarlo. Il default salvato dal background
a fine match non conosce i comandanti (stima probabilistica, ora corretta grazie alla firma).
