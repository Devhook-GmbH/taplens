# ADR-0004 — Cloudflare Pages in direct upload e state OpenTofu cifrato su R2

**Stato:** accettata · 2026-12-08

**Decisione.** Il progetto Pages è creato da OpenTofu senza integrazione Git: deploya solo la CI
(`wrangler pages deploy`) dopo che tutti i controlli sono verdi, con smoke test post-deploy. Lo state
OpenTofu sta su R2 (backend S3, lock nativo) ed è cifrato lato client (AES-GCM, PBKDF2) con
`enforced = true` per state e plan.

**Conseguenze.** Un solo percorso di deploy, riproducibile; il bucket contiene solo ciphertext. La
passphrase va custodita nel password manager.
