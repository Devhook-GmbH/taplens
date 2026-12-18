# ADR-0051 — Metagame live: tutti i mazzi elencati degli ultimi 30 giorni, in ogni formato

**Stato:** accettata · 2026-12-17 (implementata: `packages/shared/src/metagame/endstep-metagame.ts`,
`apps/extension/src/lib/metagame/endstep-metagame-sync.ts`). Estende ADR-0048 (che lo faceva solo per
Duel Commander) e ADR-0049. Corretta da ADR-0054: Standard e Pioneer hanno mazzi, nelle partite
libere (`population=casual`).

**Contesto.** Nella dashboard (Sideboard → "Modifica un piano") il menu "Archetipo avversario" mostra
gli archetipi del formato del mazzo scelto (ADR-0036). Per i formati da 60 carte tenevamo solo i primi
40 mazzi del client (86–92 % della quota): gli altri 170+ per formato non si potevano scegliere né
riconoscere. Misure del 2026-12-17 (finestra 30 giorni): Pauper 212 mazzi, Premodern 210, Modern 222,
Legacy 144, Vintage 34, Duel Commander 477, tutti con le carte chiave (`keyCards`); **Standard,
Pioneer e Historic: 0 mazzi** (nonostante le iscrizioni).

**Decisione.**
1. Ogni formato live legge tutte le pagine dell'elenco (50 mazzi a richiesta, massimo 500): ~20
   richieste in più per una lettura completa (~270 in tutto, sotto il limite di 400 di ADR-0049).
2. Liste carte solo per i primi 40; gli altri mazzi entrano con le loro carte chiave (terre base
   escluse) a peso 0,3, i mazzi Commander con il solo comandante a peso 0,001 come prima. Verificato
   su Premodern: le stime dei mazzi principali non cambiano (Moneyball Black 91 %, Gruul Goblins 98 %,
   Landstill), e un mazzo minore si riconosce dalle sue carte (Charcoal Diamond + Pox → Mono-Black Pox
   96 %, prima Moneyball Black 4 %).
3. Cache live alla revisione 3: ogni formato viene riletto una volta; la copia precedente resta in
   uso nel frattempo.
4. Aggiornamento: invariato e almeno settimanale (rilettura se il client ricostruisce il formato,
   `derivationVersion`, o dopo 7 giorni; al massimo una volta l'ora; ADR-0026, ADR-0049).

**Formati senza fonte live.** Standard e Pioneer (0 mazzi su endstep.cc), Historic (0 iscrizioni) e
Brawl, Timeless, Alchemy, Penny (non giocati su endstep.cc) restano sul catalogo curato
(`scripts/metagame/archetypes.source.json`), oggi fermo per decisione del proprietario. Per averli
aggiornati serve un'altra fonte: un feed con licenza (`METAGAME_SOURCE_URL`, già previsto da ADR-0019)
o la cura a mano; MTGGoldfish resta escluso (ADR-0019). Appena endstep.cc pubblicherà mazzi per
Standard o Pioneer, entreranno da soli con la stessa lettura.

**Conseguenze.** Informativa invariata (stesse richieste anonime, stessa frequenza). Elenchi più
lunghi nei menu (select nativi, ricerca per lettera). Nessun codice nel bundle di gioco.
