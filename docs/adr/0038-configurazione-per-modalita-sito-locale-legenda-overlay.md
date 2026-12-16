# ADR-0038 — Configurazione per modalità, nessuna richiesta a un sito locale, niente legenda del `◆`

**Stato:** accettata · 2026-12-16 (implementata: `apps/extension/wxt.config.ts`,
`apps/extension/src/{entrypoints/background.ts,lib/metagame/catalogue-sync.ts}`,
`packages/shared/src/env/primitives.ts`, `packages/ui/src/overlay/Overlay.tsx`)

**Contesto.**
- Un'estensione non pacchettizzata, compilata in locale e caricata in Chrome, chiedeva il catalogo a
  `http://localhost:4321/meta/archetypes.json`. Con il sito di sviluppo spento, il service worker
  mostrava un errore di rete o CORS.
- `wxt.config.ts` caricava `apps/extension/.env` in `process.env` prima del caricatore di WXT. Così i
  valori di `.env` battevano `.env.production[.local]`, e qualsiasi `pnpm build`, `pnpm verify` o E2E
  riscriveva `.output/chrome-mv3` con i valori locali, anche quella cache di turbo.
- La riga di legenda sotto «Carte viste» («◆ Carta tipica di …», ADR-0032) aggiungeva rumore in
  partita.

**Decisione.**
1. **Configurazione per modalità.** La configurazione è caricata solo dal caricatore di WXT:
   - `.env`, poi i file della modalità sopra (`.env.production[.local]` per `wxt build`,
     `.env.development[.local]` per `wxt` dev);
   - le variabili già presenti nella shell o in CI vincono sempre.
   Per una build locale da usare nel browser contro il sito pubblico, si mettono i valori pubblici in
   `apps/extension/.env.production.local`, ignorato da git (`docs/setup-secrets.md` §7).
2. **Avviso a build.** Una build di produzione con `WXT_SITE_URL` locale resta permessa (verify, E2E),
   ma `build:before` la segnala con un avviso. L'avviso cita solo il nome della variabile.
3. **Nessuna richiesta a un sito locale.** Se `WXT_SITE_URL` è un indirizzo di loopback (`localhost`,
   `127.0.0.1`, `[::1]`, `isLoopbackUrl`), il background non controlla il catalogo pubblicato
   (`CatalogueSync` con `url: null` ⇒ `skipped/no-site`) e usa il seed incluso. Il seed viene dallo
   stesso repository della copia locale: non si perde nulla, e nessun errore di rete finisce nel
   service worker.
4. **Niente legenda del `◆`.** Il segno resta, con nome accessibile e tooltip nativo. La riga sotto
   l'elenco è rimossa (sostituisce il punto 2 dell'ADR-0032).

**Conseguenze.**
- In sviluppo il refresh del catalogo pubblicato non si prova più contro il sito locale. Lo coprono
  i test unitari con `fetch` simulato e la CI, che compila con i valori pubblici.
- Su touch e a tastiera il significato del `◆` non è più scritto per esteso. Resta il nome
  accessibile per le tecnologie assistive, e il tooltip su desktop.
