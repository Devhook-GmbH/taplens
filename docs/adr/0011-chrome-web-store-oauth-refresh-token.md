# ADR-0011 — Chrome Web Store: OAuth 2.0 con refresh token al posto di Workload Identity Federation

**Stato:** accettata · 2026-12-12 · sostituisce [ADR-0005](0005-chrome-web-store-keyless.md)

**Contesto.** ADR-0005 prevedeva un service account ottenuto via Workload Identity Federation. Il Web
Store autorizza i service account solo per i **Group Publisher**; il nostro account sviluppatore è un
publisher individuale, quindi quella strada non è percorribile. L'API v1.1 (l'unica che `wxt submit`
alimenta direttamente con client ID/secret/refresh token) è stata spenta il 15 ottobre 2026.

**Decisione.** Credenziali OAuth 2.0 del proprietario dell'estensione nei Secrets di repository
(`CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, validati con Zod in
`packages/shared/src/env/release.ts`). Nello step di pubblicazione `tools/release` (`submit-chrome`)
scambia il refresh token con un access token di circa 1 ora (scope `chromewebstore`, verificato) e
avvia `wxt submit` con API v2 passandoglielo solo nell'ambiente del processo figlio, senza le
credenziali OAuth: mai stampato, mai nella shell, in output, `GITHUB_ENV` o argomenti di comando (e
quindi nessun `::add-mask::`, aggirabile con `::stop-commands::`). Resta l'environment
`chrome-web-store`; il permesso `id-token` viene rimosso.

**Conseguenze.** Esiste un segreto a lunga durata: rotazione e revoca documentate in
`docs/setup-secrets.md` §4; la schermata di consenso OAuth deve essere _In production_ (in _Testing_ il
token scade in 7 giorni). Se l'account passa a Group Publisher si può tornare a WIF (ADR-0005)
cambiando solo lo step di pubblicazione.
