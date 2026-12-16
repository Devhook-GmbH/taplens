# ADR-0029 — Overlay ridimensionabile dai bordi, logo che apre la dashboard

**Stato:** accettata · 2026-12-15 (estende i punti 1 e 2 di ADR-0020)

**Contesto.** L'overlay espanso aveva una larghezza fissa (36rem in partita, 20rem fuori) e un'altezza
che seguiva il contenuto: su schermi piccoli o tavoli affollati copriva troppo, su schermi grandi
sprecava spazio. Il logo nell'header serviva solo come maniglia per spostarlo, e dalla partita non
c'era un modo rapido per aprire lo storico e le statistiche.

**Decisione.**
1. **Ridimensionamento libero** da ognuno dei quattro bordi e dei quattro angoli, con le stesse regole
   del trascinamento (Pointer Events, soglia di 4 px, `setPointerCapture`, propagazione fermata, 8 px
   dai bordi della finestra). Le maniglie sono strisce di 6 px dentro il bordo del pannello (12 px con
   un puntatore grossolano), solo per il puntatore e nascoste alle tecnologie assistive, con il cursore
   di sistema e un leggero colore al passaggio. Il bordo opposto resta fermo. Le maniglie mancano sulla
   landing, dove l'overlay è `inline`.
2. **Si salvano solo i lati trascinati.** Un bordo fissa una dimensione e l'altra segue il contenuto,
   un angolo le fissa entrambe. Senza questa regola, allargare il pannello d'attesa (alto circa 120 px)
   ne salverebbe l'altezza e schiaccerebbe il pannello della partita. Preferenza `overlay.size.v1`
   (`{ width?, height? }`) in `chrome.storage.local`, validata in lettura: un lato non valido o sotto la
   soglia vale come dimensione predefinita. La copre già la privacy policy ("lo stato dell'overlay").
   "Ripristina posizione e dimensioni" (pulsante o doppio clic sull'header) azzera entrambe.
3. **Soglia di chiusura** a 240 × 150 px: se un lato trascinato scende sotto la soglia (il disegno si
   ferma a 160 × 96 px), il pannello mostra "Rilascia per ridurre TapLens". Al rilascio si riduce
   all'icona di 48 px, e alla riapertura torna all'ultima dimensione usabile, quella che aveva prima del
   gesto. La dimensione troppo piccola non viene mai salvata.
4. **Layout responsivo** con container query: due colonne da 460 px di larghezza (prima `@lg`, 512 px),
   sotto una colonna sola. L'header va su una riga e i testi lunghi finiscono con i puntini, senza mai
   uscire dal pannello.
5. **Logo → dashboard.** Nel pannello espanso, un clic sul logo (non un trascinamento, una volta sola
   anche con il doppio clic) chiede al background `dashboard:open`, e il background apre
   `dashboard.html` subito dopo la scheda della partita. Il logo resta la maniglia per spostare
   l'overlay (trascinamento e frecce), con un tooltip e un nome accessibile propri. La cattura del
   puntatore va sulla maniglia premuta e non sull'header: il browser manda il `click` all'antenato
   comune tra pressione e rilascio, e con la cattura sull'header il logo non lo riceverebbe. L'icona
   ridotta non cambia (clic = espandi, trascinamento = sposta).
   *Aggiornamento (2026-12-16).* Il doppio clic si riconosce dal numero di clic **e** da un'apertura
   del logo meno di 1 s prima: un clic rapido "pillola, poi logo" (il logo si apre sotto il puntatore)
   il browser lo conta come doppio, ma è il primo clic sul logo e deve aprire la dashboard. Se la
   scheda della partita non accetta schede accanto (finestra di un'app installata o popup), la
   dashboard si apre in una finestra normale portata in primo piano, o in una nuova finestra; ogni
   fallimento finisce nel log diagnostico (`dashboard.open-failed`) invece di sparire, e uno script
   orfano si ritira. E2E: clic nell'attesa e durante la partita, posizione e opener, trascinamento
   che non apre nulla.
6. **Dashboard → sito pubblico.** Nella sidebar, il logo TapLens è un link a `WXT_SITE_URL` (nuova
   scheda, `noopener`), accanto al link "Sito di TapLens" che già c'era nel piè di pagina. L'URL non è
   scritto nel codice.

**Conseguenze.** Il JS dell'estensione cresce di circa 1,4 KB gzip: con il build Firefox, 277,3 KB su
278 KB (misura di `pnpm quality`). Il budget resta rispettato, ma il margine è sotto 1 KB. Per ridimensionare
serve il puntatore: da tastiera si sposta l'overlay e si ripristina la dimensione predefinita, ma non si
sceglie una dimensione (WCAG 2.5.7 chiede un'alternativa a un solo puntatore per i trascinamenti:
resta un miglioramento possibile).
