# ADR-0039 — Demo ridimensionabile nella cornice, CTA per ogni browser, manutenzione Pulse nei deploy

**Stato:** accettata · 2026-12-16 (implementata: `packages/ui/src/overlay/{Overlay.tsx,use-overlay-position.ts}`,
`apps/web/src/components/{Hero.astro,OverlayDemo.tsx}`, `apps/web/src/i18n/*.ts`,
`apps/web/src/lib/{availability.ts,llms.ts}`, `.github/actions/pulse-maintenance/action.yml`,
`.github/workflows/{cd-web.yml,cd-backend.yml}`)

**Contesto.**
- La demo dell'hero mostrava l'overlay vero ma statico (`placement="inline"`): chi visita il sito non
  poteva provare il ridimensionamento per bordi e angoli né la riduzione alla lente (ADR-0029).
- La CTA diceva «Aggiungi a Chrome» anche a chi usa Edge, Brave o Firefox.
- I deploy della landing e del backend possono far scattare per qualche secondo i monitor di Devhook
  Pulse: falsi allarmi.

**Decisione.**
1. **`placement="contained"`.** Terzo posizionamento dell'overlay: stesso comportamento di `fixed`
   (trascinamento, bordi e angoli, sotto 240×150 px si riduce alla lente e si riapre all'ultima
   dimensione utile, Reset), ma `absolute` e limitato al box del genitore posizionato
   (`offsetParent`, area di padding) invece che alla finestra. Nessun codice nuovo di geometria:
   `use-overlay-position` misura solo un'area diversa.
2. **Cornice a altezza fissa.** La cornice browser dell'hero ha un'altezza per breakpoint (60rem,
   44rem da `sm`, 60rem da `lg`) pari alla dimensione naturale della demo: la pagina non si riassesta
   mai durante il ridimensionamento e l'overlay non può uscire dalla cornice (`overflow-hidden`).
   La larghezza di default lascia 20 px per lato, così su desktop resta a una colonna come prima.
3. **CTA «Aggiungi al browser».** In tutte e cinque le lingue. La fascia dell'hero nomina Chrome,
   Edge, Brave e Firefox «in arrivo»; la FAQ dice che Safari non è ancora supportato. L'interruttore
   `FIREFOX_ADDON` (B6) resta: con `'live'` Firefox perde «in arrivo» e entra nella descrizione meta.
   `llms.txt` ha le sezioni «Browser support» e «Formats» con le stesse regole.
4. **Manutenzione Pulse.** `cd-web.yml` e `cd-backend.yml` aprono una finestra di manutenzione Pulse
   prima del deploy e la chiudono alla fine del job (`if: always()`); la finestra scade comunque dopo
   15 minuti. La action chiama l'endpoint MCP documentato di Pulse (`tools/call`
   `start_maintenance` / `stop_maintenance`, chiave con scope `maintenance:trigger`), perché i
   percorsi della CI/CD API REST non sono pubblicati. Finestra e non pausa: se la chiusura fallisce,
   il monitor non resta spento. **Fail-open:** chiavi assenti o Pulse irraggiungibile ⇒ notice o
   warning, il deploy procede. Chiavi opzionali in `OPTIONAL_KEYS`, documentate in
   `docs/setup-secrets.md`.

**Conseguenze.**
- Su mobile la demo, rimpicciolita, scorre dentro il pannello come l'estensione in una finestra
  piccola; a dimensione di default non c'è scroll annidato.
- L'estensione include le poche classi di `contained` (budget controllato con `pnpm quality`).
- Durante un deploy i monitor coperti non segnalano nulla per al massimo 15 minuti, smoke test
  compreso: un sito rotto dopo il deploy fa fallire il job, e Pulse riprende i controlli alla chiusura.
