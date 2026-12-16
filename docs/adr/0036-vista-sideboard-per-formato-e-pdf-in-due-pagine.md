# ADR-0036 — Vista Sideboard per formato, piani scelti sulle carte del mazzo, PDF in due pagine

**Stato:** accettata · 2026-12-16 (implementata: `packages/shared/src/domain/matchup-plans.ts`,
`packages/shared/src/pdf/text-pdf.ts`, `apps/extension/src/entrypoints/dashboard/{GuidesPanel,CardPicker,deck-sheet}.ts(x)`,
`lib/decks/{client-deck-service,guide-service}.ts`, `entrypoints/endstep.content/OverlayApp.tsx`)

**Contesto.** La vista Sideboard della dashboard aveva quattro difetti: (1) il menu degli archetipi
avversari elencava tutti i formati (un mazzo Commander proponeva «Izzet Prowess · Standard»);
(2) i piani si scrivevano a mano in due textarea «In»/«Out»; (3) gli scambi realmente fatti nelle
partite registrate (la memoria di sideboard, ADR-0025/0030) non comparivano: «nessuna guida»;
(4) il PDF era un elenco di testo senza struttura né marchio.

**Decisione.**
1. **Gerarchia Formato → Mazzo → Archetipi.** Pulsanti di formato (`aria-pressed`) ricavati dai
   mazzi, ordinati per ultima partita; si apre sul formato del mazzo giocato per ultimo. Il menu
   mazzi mostra solo i mazzi di quel formato; gli archetipi sono solo quelli del formato (catalogo)
   più quelli affrontati con il mazzo in quel formato. «Altro» (ADR-0033) non è un matchup.
2. **Una sola vista per mazzo** (`deckMatchups`, puro, in `shared`; messaggio `sideboard:matchups`
   al background): per ogni archetipo con una guida salvata o con scambi registrati, la guida e la
   memoria (stesso calcolo del piano tra i game: matchup stretto mazzo × formato × archetipo,
   archetipo scelto dal giocatore altrimenti stima sicura). Le guide di archetipi di altri formati
   restano salvate ma non si mostrano; una guida per un archetipo sconosciuto al catalogo resta
   visibile. Tabella dei matchup con origine «Salvato» / «Dall'ultima partita».
3. **Editor a selezione, niente testo libero.** «Dentro» elenca la sideboard del mazzo, «Fuori» il
   mazzo principale (lista corrente), con − e + da 0 alle copie presenti (abbinamento per faccia, come
   ADR-0031). Una carta del piano non più nel mazzo resta, marcata, e si può solo togliere. Bilancio
   in tempo reale («+3 dentro / −3 fuori», `aria-live`). Scegliendo un archetipo con soli scambi
   registrati l'editor si compila da quelli: salvare li rende una guida. `guide:save` riceve il piano
   strutturato e lo rivalida con lo schema; `parsePlan` e `guides:list` sono rimossi.
4. **Overlay subito aggiornato.** La guida salvata è già la fonte di `sideboard:suggest`; in più
   l'overlay richiede il piano quando la scheda della partita torna visibile (il giocatore rientra
   dalla dashboard), senza svuotare quello mostrato nel frattempo.
5. **PDF in due pagine.** Il writer resta senza dipendenze e caricato su richiesta; guadagna
   interruzione di pagina esplicita, colonne di carte (conteggi allineati a destra), tabelle con
   intestazione ripetuta, intestazione e piè di pagina su ogni pagina. Pagina 1: lista da torneo
   (mazzo principale su due colonne bilanciate, sideboard nella terza; tre colonne senza sideboard).
   Pagina 2: guida come tabella *Archetipo avversario | Dentro | Fuori | Note*. In testa il simbolo
   TapLens disegnato in vettoriale (stessa geometria di `LensIcon`, colori dei token), in fondo
   «by {editore}» e «data · Pagina n di N». L'editore viene da `WXT_COMPANY_NAME` senza forma
   giuridica (`publisherName`): nessun nome aziendale nel codice.

**Conseguenze.** Il calcolo per mazzo classifica ogni partita passata una sola volta (memo). La
dashboard cresce di qualche KB (vedi budget in `tools/quality/src/budgets.ts`); lo script in partita
di poche decine di byte. La lista non è raggruppata per tipo di carta: non abbiamo i tipi; resta
l'ordine del mazzo, che nelle liste importate segue già quello del giocatore.
