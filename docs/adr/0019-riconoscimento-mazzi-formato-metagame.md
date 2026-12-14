# ADR-0019 — Riconoscimento del mazzo, formato e catalogo metagame settimanale

**Stato:** accettata · 2026-12-14 (implementata: `packages/shared/src/domain/deck-recognition.ts`,
`packages/shared/src/metagame/`, `scripts/metagame/`, `apps/extension/src/lib/metagame/`,
`apps/extension/src/lib/decks/match-enrichment.ts`, `.github/workflows/update-metagame.yml`)

**Contesto.** Il giocatore doveva scegliere a mano il mazzo attivo e il formato; gli archetipi erano
una lista fissa nel bundle. Il flusso di gioco (ADR-0015/0016) dà le **proprie** carte (mano, campo,
cimitero, esilio, pila; id di istanza stabili) e la dimensione del grimorio, non la lista del mazzo.

**Decisione.**
1. **Carte proprie per game**: `Game.ownCardsSeen` = per nome, il massimo di copie (id distinti) viste
   insieme. Solo locale, mai nella telemetria.
2. **Riconoscimento del mazzo** (solo carte del game 1, prima del sideboard): sovrapposizione pesata
   (peso `ln(1 + N/df)` sui mazzi salvati, terre base escluse), almeno 5 copie non base viste.
   Esatto ⇒ collega il mazzo (o una sua revisione); 1–4 copie in più rispetto a un mazzo importato ⇒
   nuova **revisione** con il diff (`+X carta`); le copie tolte non si vedono giocando e le inserisce
   il giocatore; mazzo non riconosciuto ⇒ nuovo mazzo **rilevato** (lista parziale che cresce con le
   partite), rinominabile. Il mazzo attivo scelto a mano vince sempre (registra comunque la revisione).
   Le revisioni stanno dentro il `Deck` (max 50): si sincronizzano e finiscono nel backup come il mazzo.
3. **Formato**, deterministico: etichetta del client se presente (allow-list `formatKeys`, solo nomi
   del nostro enum attraversano il bridge; non presente nelle catture del 2026-12-13) → dimensione
   del mazzo (≥ 98 Commander/Brawl, ≤ 45 limited) → legalità delle carte viste (formato più stretto
   in cui sono tutte legali, dal catalogo) con l'archetipo come spareggio → `other`. Il giocatore può
   correggere formato e mazzo dalla dashboard (`formatSource: 'user'`, `deckLink: 'user'`).
4. **Catalogo metagame**: JSON versionato e diviso per formato (schema `MetagameCatalogueSchema`), con
   la legalità delle carte come bitmask. Generato da `scripts/metagame/refresh.ts`: firme curate in
   Git (o un feed **con licenza** a `METAGAME_SOURCE_URL`) + legalità dall'API pubblica di Scryfall;
   le carte non più legali nel formato (rotazione, ban) cadono da sole. Stesso input ⇒ stessi byte.
   Nessuno scraping di siti terzi: MTGGoldfish, per esempio, limita i contenuti all'uso "personal,
   non-commercial" e ne vieta riproduzione e sfruttamento senza consenso (Terms of Use v1.1,
   /policies/terms-of-use, letti il 2026-12-14); servirebbe un accordo, e allora sarebbe un feed.
5. **Distribuzione senza rete in partita**: il seme è un asset dell'estensione (`meta/archetypes.json`,
   dati e non JS: fuori dal budget del bundle); il background chiede al nostro sito la copia pubblicata
   al massimo una volta ogni 24 h, mai durante un match, con rivalidazione ETag fatta dalla cache HTTP
   del browser (`cache: 'no-cache'` ⇒ `If-None-Match` ⇒ `304`). L'header non è impostato dallo script:
   non è CORS-safelisted e il preflight riceve 405 dall'hosting statico (verificato il 2026-12-14).
   Copia validata con Zod, salvata in `storage.local`, usata solo se più recente del seme.
6. **Classificatore**: naive Bayes multinomiale su firme pesate TF-IDF, classe "archetipo sconosciuto",
   prior = quota di metagame se presente; candidati filtrati per formato rilevato. p99 < 1 ms sul
   catalogo intero (test). Gira nel content script con il catalogo ricevuto una volta dal background.

**Workflow settimanale.** Lunedì: rigenera, valida, e se cambia apre una PR (`chore/metagame-<versione>`)
e lancia la CI su quel branch; il merge su `main` pubblica il file con il normale CI → CD.

**Conseguenze.** Nuovi campi facoltativi in `Match`/`Game`/`Deck` (righe esistenti valide, impronta di
parità invariata). Telemetria invariata (lo schema non cambia; i mazzi rilevati possono avere un
`archetypeId`, già previsto dal contratto). Informativa privacy aggiornata (download del catalogo).
Il seme Standard è un punto di partenza: va curato in `archetypes.source.json` o con un feed.
