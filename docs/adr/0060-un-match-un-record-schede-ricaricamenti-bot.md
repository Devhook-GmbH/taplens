# ADR-0060 — Un match, un record: più schede, ricaricamenti, aggiornamenti e partite contro bot

**Stato:** accettata · 2026-12-22 (`packages/shared/src/endstep/{protocol,bridge,contract,tracker,match-details-projection}.ts`,
`packages/shared/src/domain/{match-session,stats,telemetry-events}.ts`, `packages/shared/src/schemas/match.ts`,
`apps/extension/src/lib/tap/*`, `apps/extension/src/lib/tracking/*`, `apps/extension/src/entrypoints/*`).
Estende ADR-0015, ADR-0025, ADR-0031, ADR-0053 e ADR-0059. Contratto `2026.12.22.1`.

**Contesto.** Confronto con un tracker open source dello stesso client (2026-12-22) e lettura del
nostro codice. Tre P0 sull'integrità dei dati:
1. Il client invia ogni match a **tutte le schede aperte** dell'account (anche su altri dispositivi):
   ogni scheda di TapLens lo registrava, con un id casuale diverso ⇒ match doppi, non riconciliabili.
2. Una pagina che se ne va a match in corso (ricaricamento, scheda chiusa, aggiornamento
   dell'estensione) perdeva il match in memoria: dopo un ricaricamento tra i game si salvava dal
   game N in poi; dopo un aggiornamento le schede aperte restavano senza TapLens fino al
   ricaricamento (Chromium non reinietta i content script).
3. Le partite di pratica contro i bot entravano nelle percentuali di vittoria.

Vincolo: niente id del match di endstep né nomi utente salvati o letti (decisione rimandata a un ADR
dedicato), nessun allentamento del filtro privacy.

**Decisione.**
1. **Solo la scheda che gioca salva.** Il tap (MAIN) segnala `viewer-acted` quando la pagina invia
   una propria azione di gioco (`"type":"GAME_ACTION"`, solo il tipo testato, nulla letto; al massimo
   ogni 2 s). Un match si salva solo se la scheda ha agito da quando è finito il precedente; altrimenti
   diagnostica `match.played-elsewhere`. Il controllo vale solo se il tap dice di supportarlo
   (`tap-ready`, in risposta a un `hello` dello script isolato o alla sua installazione): un tap
   vecchio (pagina aperta prima dell'aggiornamento) salva come prima. Un tap per pagina (`claimTap`):
   una seconda copia non si installa.
2. **Bozza della partita in corso.** Lo script isolato scrive (max 1/s, solo se cambiata, solo per
   un match giocato qui) uno snapshot della sessione (`MatchDraftSchema`: partita, stato, liste del
   main per game, archetipo scelto) al background, che lo tiene in `chrome.storage.local`
   (`tracking.drafts.v1`) per scheda, sotto il **nostro** id casuale. Cancellata a match salvato o
   scartato. Una pagina che entra in un match trattiene i messaggi di gioco fino al primo stato
   completo; se il punteggio del client contiene tutti i game decisi della bozza (stesse vittorie
   necessarie; senza game decisi: solo lo stesso game 1 ancora in corso e una bozza < 10 min) la
   continua, altrimenti la rilascia. Scheda chiusa ⇒ la bozza può essere ripresa da un'altra scheda
   entro 30 min (una sola: `claim` esclusivo); poi, o dopo 6 h, si chiude come "uscito dal match"
   (salvata con i game decisi, altrimenti scartata), la stessa regola dell'uscita dalla schermata.
3. **Reiniezione (solo Chromium).** Permesso `scripting` (nessun avviso proprio). All'installazione
   o all'aggiornamento il background reinietta lo script isolato (e il tap solo all'installazione)
   nelle schede di endstep.cc già caricate e senza una copia viva (sonda nel mondo isolato). Lo
   script reiniettato scarta i frammenti di un game già in corso fino a uno stato o a un nuovo
   game. Firefox reinietta da sé.
4. **Bot.** Dai dettagli del match si legge solo il booleano `isBot` di ogni partecipante ⇒
   `match-players { vsBot }` ⇒ `Match.vsBot`. Il match resta nello storico (etichetta "contro un
   bot"), ma è escluso da percentuali, matchup, trend e telemetria (`countsInStats`).

**Conseguenze.** Nessun nuovo dato esce dal dispositivo; la telemetria non cambia schema (manda solo
meno). La bozza contiene le stesse categorie dello storico, solo in locale, mai in sync, backup o
diagnostica. Il bridge ha tre messaggi nuovi (`viewer-acted`, `match-players`, `tap-ready`), tutti
senza testo libero. Limiti: un match finito prima della prima azione della scheda (concessione
avversaria alla mulligan) non si salva; una bozza con 0 game decisi può essere ripresa per errore solo
se un nuovo match nella stessa scheda è già oltre il turno 1 entro 10 min. I match doppi o di bot già
registrati non vengono corretti. `Match.vsBot` è un campo nuovo: un backup esportato da questa
versione non si importa in una precedente (come per ogni campo aggiunto). Budget del bundle da
rivedere (ADR-0050). Da confermare dal vivo: due schede aperte, un solo match; ricaricamento tra i
game; partita contro un bot esclusa.
