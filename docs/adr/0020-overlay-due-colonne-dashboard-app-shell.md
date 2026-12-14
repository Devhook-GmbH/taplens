# ADR-0020 — Overlay a due colonne trascinabile, dashboard app shell con tema chiaro/scuro

**Stato:** accettata · 2026-12-14 (implementata: `packages/ui/src/overlay/`,
`packages/ui/src/styles/adaptive-theme.css`, `apps/extension/src/components/Select.tsx`,
`apps/extension/src/entrypoints/dashboard/`)

**Contesto.** L'overlay mostrava avversario e pescate in due schede: durante il game serve vederli
insieme. Era fisso in basso a destra, e su alcuni tavoli copre carte che contano. La dashboard era
una pagina unica con `<select>` nativi: la lista a tendina dei `<select>` non segue i token né un tema
chiaro, e una pagina sola diventa lunga con mazzi, guide e backup.

**Decisione.**
1. **Overlay a due colonne** (container query `@lg`, una colonna se lo spazio è poco): a sinistra il
   mazzo attivo (nome, grimorio, carte pescate, probabilità esatte di ogni carta rimasta, ADR-0016), a
   destra l'avversario (formato quando noto, archetipo con barra di confidenza, correzione manuale,
   carte viste, piano di sideboard richiudibile dal game 2). Si riduce sempre a un'icona di 48 px;
   `Esc` e Shadow DOM invariati.
2. **Posizione libera**: si trascinano l'header e la pillola con i Pointer Events (soglia di 4 px tra
   clic e trascinamento, `setPointerCapture`, propagazione fermata nello shadow root). La posizione
   resta sempre a 8 px dai bordi: durante il drag, al resize della finestra (solo visualizzazione) e
   quando l'overlay si apre o si chiude. In quel caso resta fermo l'angolo vicino al bordo, e chiudendo
   la pillola torna esattamente dov'era. Le misure usano `offset*`, non `getBoundingClientRect`,
   perché l'animazione di apertura scala il pannello. Frecce (Maiusc = passi più lunghi) sulla maniglia
   e sulla pillola, "Ripristina posizione" (pulsante o doppio clic sull'header). Preferenza
   `overlay.position.v1` in `chrome.storage.local`, validata in lettura: un valore estraneo vale come
   angolo predefinito. Sulla landing (`placement="inline"`) l'overlay non si trascina e non ha attributi
   `style` (CSP).
3. **Correzione dell'archetipo in partita**: vale per il match in corso, guida la scelta del piano di
   sideboard ed è la prima opzione della domanda di fine match. Non scrive nulla da sola: la conferma
   resta un gesto esplicito del giocatore.
4. **Dashboard app shell**: sidebar di 240 px (drawer modale sotto `md`), header con titolo, stato
   dell'archivio, tema e lingua, sezioni come frammenti dell'URL (`#overview`, `#matches`, `#decks`,
   `#guides`, `#data`): ricarica e avanti/indietro tornano sulla stessa sezione, e il titolo prende il
   focus. Import della lista anche dalla dashboard: lo stesso dialog del popup, condiviso.
5. **Select personalizzato** (combobox "select-only" WAI-ARIA APG) al posto dei `<select>` nativi nella
   dashboard e nel dialog di import. Il popup del select è `position: fixed`, quindi non viene tagliato
   da tabelle o dialog, e segue il controllo se la pagina scorre: si chiude solo quando il controllo
   esce dalla finestra. L'opzione attiva resta visibile scorrendo la
   lista stessa: `scrollIntoView` scorrerebbe anche la pagina.
6. **Tema chiaro / scuro / sistema**: `data-theme` su `<html>` e una tavolozza adattiva con
   `light-dark()` in `adaptive-theme.css`, importata solo dalle pagine dell'estensione. Overlay e landing
   restano scuri e non la caricano. I valori chiari hanno testo ≥ 4.5:1 e segni ≥ 3:1. axe verifica
   ogni sezione in entrambi i temi (`e2e/app-shell.spec.ts`). Preferenza `dashboard.theme.v1`:
   "sistema" non richiede script, quindi il primo frame segue già il sistema operativo.

**Conseguenze.** Il bundle cresce (overlay, select, testi in 5 lingue). Con la configurazione di CI
(account e sync spenti) il totale JS resta sotto il budget di 260 KB. Con `WXT_ACCOUNT_SYNC=true` lo
supera: prima di accendere l'account serve recuperare spazio o rivedere il budget. Le due nuove chiavi
di `storage.local` sono preferenze locali, coperte dalla privacy policy ("le tue preferenze, per
esempio lo stato dell'overlay").
