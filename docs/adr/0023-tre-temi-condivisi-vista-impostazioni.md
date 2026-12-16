# ADR-0023 — Tre temi condivisi da dashboard, popup e overlay; sidebar a cinque voci con Impostazioni

**Stato:** accettata · 2026-12-14 (implementata: `packages/ui/src/styles/adaptive-theme.css`,
`apps/extension/src/lib/theme.ts`, `apps/extension/src/entrypoints/dashboard/ThemePicker.tsx`,
`Shell.tsx`, `Dashboard.tsx`, `apps/extension/src/components/TelemetrySwitch.tsx`). Aggiorna i punti
4 e 6 di ADR-0020.

**Contesto.** Il tema chiaro/scuro (ADR-0020) valeva solo per la dashboard: popup e overlay restavano
scuri. Sul tavolo di gioco il grafite dell'overlay stacca dai toni del client. La sidebar aveva
"Guide di sideboard" e "Dati e impostazioni", mentre tema e lingua stavano nell'header: le
impostazioni erano sparse in tre punti.

**Decisione.**
1. **Tre tavolozze + sistema**, solo CSS: `dark` (predefinito, i valori di `tokens.css` invariati),
   `light`, `endstep` ("Tavolo": antracite calda `#181510`/`#221d15`, bordi bronzo `#3a3224`, testo
   pergamena `#d8c9a6`, segnale oro antico `#d4a84f`, flare rame — dal 2026-12-16; prima ardesia/blu
   notte) e `system` (chiaro o
   scuro con `prefers-color-scheme`). `data-theme` su `<html>` nelle pagine; nell'overlay, su un
   wrapper `display: contents` dentro lo Shadow DOM (non cambia il layout né il trascinamento).
   Nessun asset né script in più: il blocco `endstep` sovrascrive le variabili `--color-*`.
2. **Una sola preferenza** per tutte le superfici, chiave `dashboard.theme.v1` mantenuta (rinominarla
   farebbe perdere la scelta a chi aggiorna). Valori sconosciuti ⇒ `dark`. Ogni superficie la
   osserva (`chrome.storage.onChanged`): cambiando tema nelle Impostazioni, popup e overlay aperti si
   ridipingono subito, senza ricaricare. Fino a 0.3.x il valore assente valeva "sistema"; ora vale
   "scuro", come chiesto (chi aveva scelto esplicitamente non nota differenze).
3. **Nome mostrato:** il tema si chiama "Tabletop" / "Tavolo" e la descrizione cita endstep.cc solo
   come compatibilità ("si fonde con il tavolo di endstep.cc"): il marchio Endstep non entra nei nomi
   del prodotto (regola privacy/legale). L'id interno resta `endstep`.
4. **Sidebar a cinque voci:** Panoramica, Partite, Mazzi, Sideboard, Impostazioni. Le Impostazioni
   raccolgono tema (radio nativi con anteprima della tavolozza vera), lingua, opt-in telemetria
   (`TelemetrySwitch`, condiviso con il popup, permesso Firefox chiesto nel clic), account (solo con
   `WXT_ACCOUNT_SYNC`, composto in `main.tsx` perché le build senza flag non ne portino il codice) e
   backup/ripristino JSON/CSV. Restano raggiungibili anche se lo storico non si carica. Gli URL di
   0.3.0 `#guides` e `#data` portano a Sideboard e Impostazioni.
5. **Contrasto:** `theme-contrast.test.ts` legge il CSS e verifica WCAG 2.2 AA in tutte e tre le
   tavolozze (testo ≥ 4.5:1 su ink-800…950, testo ink-950 su lens/flare ≥ 4.5:1, segni ≥ 3:1). Gli
   E2E passano axe su ogni sezione della dashboard, sull'overlay (aperto e ridotto) e sul popup in
   Dark, Light ed Endstep.

**Conseguenze.** Il JS dell'estensione cresce di circa 1 KB gzip (261,3 KB, nel budget di 268 KB
deciso il 2026-12-14). Il CSS sale a 15,9 KB su 16: è il margine più stretto, e il prossimo stile in
più richiede di recuperare spazio o una decisione sul budget (`tools/quality/src/budgets.ts`).
Gli screenshot dello store mostrano la dashboard in Dark ed Endstep.
