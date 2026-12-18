# ADR-0054 — Metagame live: partite classificate e libere, Standard e Pioneer inclusi

**Stato:** accettata · 2026-12-18 (implementata: `packages/shared/src/endstep/contract.ts`,
`packages/shared/src/metagame/endstep-metagame.ts`,
`apps/extension/src/lib/metagame/endstep-metagame-sync.ts`). Corregge ADR-0051 ("Standard e Pioneer:
0 mazzi") ed estende ADR-0049.

**Contesto.** L'elenco dei mazzi dell'API pubblica di endstep.cc ha due popolazioni
(`population=rated|casual`; ogni altro valore è un 400) e per default restituisce solo `rated`.
Standard e Pioneer non hanno partite classificate (`hasRatedPlay: false` in `/formats`): per questo
leggevamo 0 mazzi pur con migliaia di iscrizioni. Negli altri formati `rated` è circa i due terzi:
rated + casual = le `registrations` del formato, e un mazzo ha lo stesso slug in entrambe. Misure del
2026-12-18 (finestra 30 giorni, rated + casual uniti): Pauper 226 mazzi (prima 211), Premodern 227
(209), Modern 254 (223), Duel Commander 573 (477, oltre il vecchio tetto di 500), Legacy 156 (145),
Vintage 54 (35), **Standard 122 (0), Pioneer 53 (0)**; Historic 0 iscrizioni in entrambe.

**Decisione.**
1. Per ogni formato si leggono tutte le pagine di entrambe le popolazioni (solo `casual` se il client
   dice `hasRatedPlay: false`) e si uniscono per slug: quota = iscrizioni del mazzo nelle due
   popolazioni / iscrizioni del formato nelle due. La popolazione richiesta vale per la pagina,
   qualunque cosa dica il corpo.
2. Lista carte dei primi 40 dalla popolazione in cui il mazzo è più giocato (una richiesta per mazzo,
   come prima); gli altri con le carte chiave (ADR-0051).
3. Tetti: 2000 mazzi per formato (catalogo e lettura live) e 600 richieste per esecuzione. Sono
   protezioni contro dati anomali, non tagli: il formato più grande (Duel Commander) ne ha 573. Il
   catalogo pubblicato sul sito resta sotto gli 80 per formato, quindi le versioni ≤ 0.5.0 (tetto 500)
   continuano a leggerlo.
4. Cache live alla revisione 4: ogni formato viene riletto una volta; la copia precedente resta in
   uso nel frattempo.

**Verifica.** Lettura completa reale il 2026-12-18 con la classe di sincronizzazione: 386 richieste,
210 s, 8 formati aggiornati, nessuno in sospeso; cache di 696 KB in `storage.local` (quota 10 MB).

**Formati senza fonte live.** Historic (0 iscrizioni su endstep.cc) e Brawl, Timeless, Alchemy, Penny
(non pubblicati) restano sul catalogo curato. Appena endstep.cc avrà iscrizioni per Historic, entrerà
da solo con la stessa lettura. Altrimenti serve un feed con licenza (`METAGAME_SOURCE_URL`, ADR-0019);
MTGGoldfish resta escluso.

**Conseguenze.** Informativa invariata: stesse richieste anonime, al massimo una volta l'ora, solo
formati cambiati. Il picco di una lettura completa passa da ~270 a ~390 richieste, sempre con la
riserva di 150 lasciata al client. Nessun codice nel bundle di gioco.
