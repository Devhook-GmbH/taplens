# ADR-0021 — Aggiornamenti senza perdita di dati: storico schema, snapshot pre-migrazione, test di upgrade

**Stato:** accettata · 2026-12-14 (implementata: `apps/extension/src/lib/db/database.ts`,
`apps/extension/src/lib/db/migration-guard.ts`, `apps/extension/src/lib/db/migration.test.ts`)

**Contesto.** Partite, mazzi, revisioni, guide e impostazioni vivono solo sul dispositivo
(IndexedDB via Dexie, `chrome.storage.local`). Un aggiornamento dallo store (0.2.0 → 0.3.0 e oltre)
apre il database con uno schema più nuovo: una versione Dexie modificata per errore, o un
`upgrade()` sbagliato, cancellerebbe dati che l'utente non può ricostruire.

**Decisione.**
1. **Storico schema append-only:** `SCHEMA_HISTORY` elenca ogni versione rilasciata; un test la
   congela. Le versioni nuove aggiungono tabelle o indici; se devono trasformare righe lo fanno con
   un `upgrade()` che riscrive, mai che cancella. I campi nuovi sono opzionali (lettura tollerante).
2. **Snapshot pre-migrazione:** al primo `open()` che aggiornerebbe lo schema, le tabelle con dati
   dell'utente (`matches`, `decks`, `guides`; non `diagnostics`) sono lette grezze, come le ha lasciate
   la versione precedente, e salvate in `chrome.storage.local` (`storage.preMigrationSnapshot.v1`);
   se non ci stanno (niente `unlimitedStorage`, Firefox lo chiederebbe all'aggiornamento) in un
   database a parte, `taplens-backup`. L'auto-open di Dexie passa dallo stesso `open()`: nessuna
   query arriva prima dello snapshot.
3. **Ripristino automatico:** nell'handler `ready` di Dexie (prima di ogni altra query) le righe che
   l'upgrade avesse perso tornano dallo snapshot; le righe presenti non vengono mai sovrascritte.
   Esiti in `diagnostics` (`storage.migrated`, `storage.rows-restored`, `storage.snapshot-failed`).
4. **Best effort:** uno snapshot non salvabile non blocca l'aggiornamento (l'upgrade IndexedDB è
   atomico: se fallisce, i dati restano come prima).
5. **Gate CI:** `migration.test.ts` apre con il codice attuale un database 0.2.0 reale (righe
   verificate sugli schemi del tag `extension-v0.2.0`) e uno 0.3.0 pre-release, con le loro chiavi di
   `chrome.storage.local`: ogni riga e impostazione deve tornare identica; il vecchio
   `telemetry.optOut.v1` non vale mai come consenso. Ogni release aggiunge la propria fixture.

**Conseguenze.** Lo snapshot occupa spazio fino al prossimo upgrade. I dati sincronizzati con
l'account opzionale restano anche sul server; lo snapshot copre chi non ha account.
