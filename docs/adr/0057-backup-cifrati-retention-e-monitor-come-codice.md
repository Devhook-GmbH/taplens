# ADR-0057 — Backup cifrati verificati, controllo della retention GDPR, monitor Pulse come codice

**Stato:** accettata · 2026-12-18 (implementata: `supabase/backup/`, `.github/workflows/backup.yml`,
`tools/monitoring/`, `.github/workflows/monitoring.yml`; dormienti finché `ENABLE_DB_BACKUP` /
`ENABLE_PULSE_RECONCILE` non sono `true`)

**Contesto.** L'audit DevSecOps/SRE del 2026-12-18 ha trovato tre buchi operativi:
- nessun backup automatico del database né procedura di ripristino (consensi agli aggiornamenti con la
  loro chiave HMAC, segnalazioni, dati sincronizzati);
- nessuna osservabilità dei purge pg_cron promessi dalla privacy policy (12 mesi, 30 giorni, …): un job
  fermo sarebbe passato inosservato;
- monitor Pulse configurati a mano: il deploy di ADR-0044 (GET di `bug-report-ingest` → 303 verso
  `/support`) ha aperto un incidente di 84 minuti (16:55–18:19 UTC) perché il monitor faceva GET; la
  correzione (POST → 403 `origin_not_allowed`) esisteva solo nella console. La funzione `updates` non
  aveva monitor.

**Decisione.**
1. **Backup** (`backup.sh`, job notturno): dump logico con la Supabase CLI pinnata (sola lettura), dati
   di `public` + `auth` senza sessioni/token/audit log; **ripristino di prova** a ogni esecuzione su
   uno stack locale costruito dalle migration del commit (conteggi identici al manifest); cifratura
   `age` verso una chiave **pubblica** in Variable (la CI non può decifrare; la privata solo nel
   password manager); upload su R2 nel bucket già esistente dello state, prefisso dedicato, con lo
   stesso token R2 (nessuna credenziale nuova); retention 30 giorni con gli ultimi 7 sempre tenuti,
   applicata dallo script dopo un upload verificato (dimensione). Ripristino = migration, poi dati.
2. **Retention watchdog**: un'unica query in sola lettura (`retention-check.sql`) verifica che i 4
   purge pg_cron siano attivi e riusciti nelle ultime 26 h e che nessuna riga superi la sua finestra.
3. **Allarmi**: ogni job pinga il proprio heartbeat Pulse come ultimo step; un errore lo salta e
   Pulse allarma. Gli URL di ingest sono Secrets (sono credenziali), il ping non li mette mai in argv.
4. **Monitor come codice** (`tools/monitoring`): i 9 monitor del progetto `taplens` sono dichiarati in
   TypeScript, renderizzati dalle Variables pubbliche (nessun dominio nel codice) e riconciliati via MCP
   con una chiave separata `monitors:write`: adozione per nome, creazione se mancano, mai cancellazioni,
   heartbeat in pausa finché il job notturno è spento, avviso con il comando esatto se le liste delle
   finestre di manutenzione divergono. Gira al push, ogni giorno (deriva corretta) e a mano (`plan`).

**Alternative scartate.** PITR/backup del piano Supabase: restano nello stesso fornitore e account, e
sul piano Free non esistono. Bucket R2 dedicato con lifecycle OpenTofu: richiede permessi R2 al token
Cloudflare e un nuovo token S3 (passi manuali); la retention dello script dà lo stesso risultato. Restore
drill con decifratura in CI: richiederebbe la chiave privata in CI.

**Conseguenze.** Un backup caricato è stato ripristinato con successo quella notte; la perdita massima
è di 24 h. Chi usa Storage o aggiunge seed nelle migration deve aggiornare `backup.sh` (lo dice il
runbook, e il ripristino di prova fallisce prima). Prima dell'accensione: località UE del bucket e
frase sui backup nella privacy policy (revisione legale).
