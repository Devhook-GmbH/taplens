# ADR-0008 — Internazionalizzazione in 5 lingue con contratto derivato dall'inglese

**Stato:** accettata · 2026-12-08

**Decisione.** Lingue supportate: `en` (default e fallback), `it`, `de`, `es`, `fr`, definite in
`packages/shared/src/i18n`. Per ogni superficie (landing + testi legali, admin, overlay, popup e scheda
store) c'è un file per lingua; il file inglese è il master e il tipo delle traduzioni è
`Messages<typeof en>`. `assertCompleteTranslations` (schema Zod derivato dal master: chiavi, lunghezza
degli array, placeholder `{x}`, stringhe vuote) gira a inizio `astro build`, nel hook `build:before` di
WXT e nei test. Il runtime i18n è senza Zod (finisce nel bundle del browser); lo schema è in
`@taplens/shared/i18n/schema`.

**Routing.** Inglese senza prefisso (`/`, `/privacy`), le altre lingue con prefisso (`/it`, `/de/cookie`),
`hreflang` per tutte + `x-default`, sitemap multilingua. `/en/*` → 301 verso la radice. Al primo
accesso uno script inline (hash CSP) porta alla lingua del browser solo dagli URL senza prefisso; la
scelta esplicita del selettore è salvata in `localStorage` e prevale. Estensione: preferenza
`ui.locale.v1` in `chrome.storage` condivisa da popup e overlay (cambio istantaneo), `_locales`
generati dai dizionari.

**Conseguenze.** La home `/` passa dall'italiano all'inglese (gli italiani vengono reindirizzati a `/it`).
I testi legali tradotti sono bozze: prevale la versione italiana (`docs/legal-review.md`).
