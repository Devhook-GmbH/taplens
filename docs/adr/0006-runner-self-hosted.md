# ADR-0006 — Runner GitHub Actions self-hosted con selezione centralizzata

**Stato:** accettata · 2026-12-08

**Decisione.** Ogni job usa un'unica espressione `runs-on` (`RUNNER_EXPRESSION` in
`tools/ci-guard`): default `["self-hosted","linux","x64"]`, override con la variabile JSON
`RUNNER_LABEL`, PR da fork sempre su runner GitHub-hosted. `ci-guard` rifiuta label scritte a mano.

**Conseguenze.** Cambio flotta o rollback = una variabile, nessuna modifica ai workflow. I runner
devono essere effimeri e avere Docker e `sudo` senza password (`docs/self-hosted-runners.md`); i
container girano con l'utente del runner (`--user`).

**Aggiornamento 2026-12-12.** L'immagine della flotta non include `gh` né le librerie dei browser:
`.github/actions/setup` installa `gh` (versione fissa, SHA-256 verificato) e le dipendenze Playwright
(`--with-deps`) a ogni job; la verifica pre-checkout dei CD usa `actions/github-script`.
