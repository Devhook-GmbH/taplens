# ADR-0006 — Runner GitHub Actions self-hosted con selezione centralizzata

**Stato:** accettata · 2026-12-08

**Decisione.** Ogni job usa un'unica espressione `runs-on` (`RUNNER_EXPRESSION` in
`tools/ci-guard`): default `["self-hosted","linux","x64"]`, override con la variabile JSON
`RUNNER_LABEL`, PR da fork sempre su runner GitHub-hosted. `ci-guard` rifiuta label scritte a mano.

**Conseguenze.** Cambio flotta o rollback = una variabile, nessuna modifica ai workflow. I runner
devono essere effimeri e avere Docker e le librerie di Chromium preinstallate
(`docs/self-hosted-runners.md`); i container girano con l'utente del runner (`--user`).
