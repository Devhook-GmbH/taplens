# ADR-0056 — Backup completo e chiave del manifest per le build locali

**Stato:** accettata · 2026-12-18 (implementata: `packages/shared/src/domain/history.ts`,
`apps/extension/src/entrypoints/background.ts`, `apps/extension/manifest-key.ts`,
`apps/extension/wxt.config.ts`, `packages/shared/src/env/extension.ts`).

**Contesto.** Audit del 2026-12-18 sull'aggiornamento 0.5.0 → successiva: TapLens non cancella mai i
dati a un aggiornamento (schema IndexedDB solo in aggiunta, snapshot prima di ogni migrazione, nessuna
chiave di storage rinominata). Due lacune: (1) il backup JSON conteneva solo partite e mazzi, non i
piani di sideboard, i nomi di mazzo scritti dal giocatore (ADR-0045) né il mazzo attivo; (2) la build
non pacchettizzata non ha `key` nel manifest, quindi Chromium ne ricava l'ID dal percorso della
cartella: caricata da un'altra cartella, è un'altra estensione con uno storage vuoto.

**Decisione.**
1. Backup formato 2: in più `guides`, `customArchetypes` e `activeDeckId`. Il formato 1 si importa
   ancora. All'import ogni riga è validata da sola; i nomi personalizzati entrano per primi; un nome
   già presente nello stesso formato (maiuscole, spazi, accenti e trattini a parte) si unisce a quello locale, e partite
   e piani importati lo seguono; un piano importato diventa IL piano per mazzo × archetipo; il mazzo
   attivo si imposta solo se non ce n'è uno e il mazzo esiste.
2. `TAPLENS_DEV_MANIFEST_KEY` (facoltativa, solo locale): chiave pubblica che fissa l'ID delle build
   Chromium non pacchettizzate. Senza prefisso `WXT_`, quindi fuori dal bundle e dall'archivio sorgenti
   AMO; mai in Firefox; una build in CI la rifiuta (e la policy CI vieta di mapparla); `wxt zip` la
   toglie sempre dal manifest del pacchetto per lo store.

**Conseguenze.** Il backup è un ripristino completo dei dati dell'utente (le preferenze di interfaccia
restano fuori). Le build dello store non cambiano. Chi aggiunge la chiave a una copia già installata
cambia ID una volta: va esportato un backup prima (`docs/setup-secrets.md` §7).
