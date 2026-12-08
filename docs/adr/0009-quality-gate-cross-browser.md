# ADR-0009 — Quality gate: cross-browser, accessibilità, Lighthouse e budget

**Stato:** accettata · 2026-12-08

**Decisione.** Gate bloccanti in CI (`CI passed` attende ogni job, verificato da `tools/ci-guard`):

- **E2E web** su Chromium, Firefox e WebKit × desktop 1440×900 e mobile 375×812: axe (WCAG 2.1/2.2 AA)
  con zero violazioni su tutte le pagine nelle 5 lingue, navigazione da tastiera (focus visibile, mai
  intrappolato, Esc), target touch ≥ 44 px, nessun overflow orizzontale.
- **Estensione**: build MV3 Chromium e Firefox; E2E reale in Chromium (axe su popup, dialog, overlay
  espanso/ridotto, tastiera, click sul tavolo mai bloccati); Firefox verificato con `web-ext lint`
  (Playwright non carica estensioni in Firefox/WebKit).
- **Lighthouse CI** sulla build servita in locale: Performance ≥ 95, Accessibility = Best Practices =
  SEO = 100 (su `/admin`, `noindex` per scelta, SEO non è valutato).
- **`tools/quality`**: budget gzip dei bundle (web, estensione Chrome e Firefox), link e ancore interni,
  header di sicurezza di `_headers` (CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, frame).
- Coverage: ogni `vitest.config.ts` usa `COVERAGE_FLOOR` (≥ 85% linee/funzioni/statement, ≥ 80% branch).

**Conseguenze.** Le dipendenze di sviluppo `@lhci/cli` e `web-ext` entrano nel monorepo; i runner
self-hosted devono avere le librerie di sistema di Chromium, Firefox e WebKit.
