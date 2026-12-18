# ADR-0052 — Indicatore "nuova versione disponibile" nella dashboard

**Stato:** accettata · 2026-12-18 (implementata: `apps/extension/src/lib/update/available-update.ts`,
`entrypoints/background.ts`, `entrypoints/dashboard/Shell.tsx`).

**Contesto.** Chi tiene aperta la dashboard (o gioca) non sa se esiste una versione più recente di
TapLens. Il browser scarica da solo gli aggiornamenti dallo store, ma mentre l'estensione è attiva
(una sua scheda aperta, una partita in corso) li trattiene fino a quando torna inattiva.

**Decisione.**
1. Fonte unica: `runtime.onUpdateAvailable`, l'evento con cui il browser segnala un aggiornamento già
   scaricato ma trattenuto. Il background ne salva il numero in `update.available.v1`
   (`chrome.storage.local`) e lo cancella all'`onInstalled` con `reason = update`.
   Nessuna richiesta nostra: niente `requestUpdateCheck` (la documentazione di Chrome lo sconsiglia,
   è soggetto a throttling) e niente lettura della pagina dello store (richiesta a terzi con IP).
2. Solo Chromium. In un service worker MV3 Chrome rimanda l'aggiornamento finché l'estensione non è
   inattiva, che il listener ci sia o no. In Firefox invece la sola presenza del listener rimanda
   l'aggiornamento fino al riavvio del browser: lì non lo registriamo.
3. La dashboard mostra, solo se il numero salvato è una versione valida più recente di quella in
   esecuzione, una riga discreta sotto il logo ("Aggiornamento disponibile: v0.6.0"), link in una
   nuova scheda alla scheda dello store. Se il numero non è più recente (aggiornamento installato),
   la riga sparisce da sola.
4. Il link si ricava dal server di aggiornamento che il browser scrive nel manifest installato
   (`update_url`: Chrome Web Store o Edge Add-ons) e dall'id dell'estensione in esecuzione: nessun id
   o URL nostro nel codice, e il link punta sempre alla copia installata. Installazioni unpacked,
   self-hosted o Firefox non hanno link e quindi nessun indicatore.

**Conseguenze.** Zero richieste di rete e zero configurazione nuove; una chiave di storage in più
(inventario in `docs/privacy-by-design.md`). Il link porta alla scheda dello store (novità, recensioni):
l'aggiornamento si installa comunque da solo quando TapLens torna inattivo, per esempio chiudendo la
dashboard. Un pulsante "Riavvia per aggiornare" (`runtime.reload()`) resta un'opzione futura.
