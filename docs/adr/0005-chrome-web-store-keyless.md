# ADR-0005 — Pubblicazione sul Chrome Web Store senza chiavi a lunga durata

**Stato:** sostituita da [ADR-0011](0011-chrome-web-store-oauth-refresh-token.md) · 2026-12-12 (accettata 2026-12-08)

**Decisione.** `wxt submit` con Chrome Web Store API v2 e token di service account ottenuto via
Workload Identity Federation (OIDC GitHub → Google, durata 15 minuti), nell'environment protetto
`chrome-web-store`. Niente refresh token OAuth o chiavi JSON nei Secrets.

**Conseguenze.** Il primo upload è manuale (vincolo del Web Store); i successivi sono automatici al
merge della release PR.
