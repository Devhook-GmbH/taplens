# ADR-0049 — Metagame live: una prima lettura completa, a ritmo della finestra del client

**Stato:** accettata · 2026-12-17 (implementata: `apps/extension/src/lib/metagame/endstep-metagame-sync.ts`,
`apps/extension/src/entrypoints/background.ts`). Modifica ADR-0026 (limite di 100 richieste, stop sotto
la riserva) ed estende ADR-0048.

**Contesto.** Con 100 richieste per esecuzione e l'esecuzione al massimo una volta l'ora, la prima
lettura copriva due formati l'ora: un giocatore nuovo, in un formato non ancora letto, restava sul
catalogo curato (es. Moneyball Black stimato "The Rock"). Misure del 2026-12-17 sull'API pubblica:
- tutti i formati con dati (Pauper, Premodern, Modern, Duel Commander, Legacy, Vintage; Standard e
  Pioneer vuoti) = ~260 richieste;
- la finestra del client è scorrevole: 300 al minuto, `x-ratelimit-remaining` risale di continuo
  (~5 al secondo), `x-ratelimit-reset` resta 60;
- il client costruisce su richiesta le liste non in cache: 0,15 s in cache, 1,5–8,7 s fredde. Una
  sola lista oltre il timeout di 10 s faceva fallire l'esecuzione intera (zero formati per un'ora), e
  un service worker con solo `fetch` in corso viene fermato dopo 30 s senza chiamate alle API
  dell'estensione.

**Opzioni.**
1. *Prima lettura completa a ritmo della finestra* (scelta): nessuna nuova richiesta in totale, solo
   prima; informativa invariata.
2. *Lettura su richiesta del formato della partita*: una seconda esecuzione entro l'ora (contro
   l'informativa) e il formato da mandare dal content script (budget del bundle di gioco esaurito).
3. *Istantanea dal nostro sito* (job pianificato che legge endstep.cc e pubblica un file): istantanea
   anche offline e il carico minimo per endstep.cc, ma ridistribuisce i loro dati: serve il consenso
   di endstep.cc, un job nuovo e la modifica dell'informativa. Resta l'evoluzione consigliata, se
   endstep.cc acconsente.

**Decisione.**
1. Un'esecuzione legge tutti i formati cambiati (fino a 400 richieste), quelli del giocatore prima,
   due richieste alla volta come prima.
2. Sotto la riserva (150 richieste lasciate alla pagina) l'esecuzione **si ferma 10 s e continua**
   invece di terminare; dopo 12 pause, o su 429/503, termina e riprende all'esecuzione successiva.
3. Timeout per richiesta 25 s (sotto i 30 s oltre cui Chrome ferma il worker). Una lista carte che va
   in timeout o risponde 5xx salta solo quell'archetipo, fino a 3 per esecuzione; oltre, il client è
   in difficoltà e l'esecuzione termina (limite orario).
4. Una chiamata senza dati (`runtime.getPlatformInfo`) prima e dopo ogni richiesta tiene vivo il
   worker fino alla fine dell'esecuzione; se viene fermato comunque, ADR-0048 §5 la riprende.

**Verifica** (Chromium, build reale, API reale, profilo nuovo): tutti e 6 i formati in 147 s (252
richieste, minimo `remaining` 182, nessuna pausa), con le liste fredde; con la cache del client
calda Pauper e Premodern arrivano in ~10 s. L'overlay usa i dati nuovi dal game successivo (ADR-0048).

**Conseguenze.** Informativa invariata: sempre al massimo un'esecuzione l'ora, solo formati
cambiati, entro i limiti di frequenza del client. Picco una tantum di ~260 richieste dopo
l'installazione invece di distribuirle su più ore. JS dell'estensione +100 B gzip (Firefox, build
come CI: 310 236 / 310 272 B).
