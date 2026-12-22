# ADR-0063 — Id del match, chiave dell'avversario e rating: solo sul dispositivo

**Stato:** accettata · 2026-12-22 (decisione del titolare). Modifica il confine di ADR-0003 (local-first)
e del filtro di ADR-0015/0025 (proiezioni allow-list nella pagina), solo per i campi qui sotto.
Estende ADR-0060 (un match, un record), ADR-0062. Testi legali da rivedere con il legale
(`docs/legal-review.md`).

**Contesto.** Tre funzioni del confronto con un tracker open source dello stesso client chiedono dati
che il filtro finora escludeva: importare i match passati dallo storico di endstep.cc (e non
duplicarli), il bilancio contro un avversario e il proprio rating nel tempo. Servono: l'id del match di
endstep, un modo di riconoscere lo stesso avversario, il rating del giocatore.

**Decisione.** Tre campi nuovi, **solo sul dispositivo**:

| Campo | Cosa | Da dove |
| --- | --- | --- |
| `Match.endstepMatchId`, `Match.endstepHistoryId` | id del match (dettagli del match) e della riga di storico da cui è importato (lo storico usa altri id) | risposte del client che la pagina chiede da sé; lo storico solo su richiesta del giocatore |
| `Match.opponentKey` | HMAC-SHA-256 del nome utente dell'avversario (minuscolo, senza spazi ai lati), 128 bit in base64url | chiave casuale di 256 bit creata sul dispositivo (`privacy.opponent-key.v1`), usata e tenuta **solo** nel background |
| `Match.rating` | il **proprio** rating, posizione e "provvisorio" all'inizio di un match classificato | `/api/ranked/players` di endstep.cc, letto dalla pagina con la sessione già aperta, solo per il proprio nome e il formato del match |

Regole:
1. **Nessun nome in chiaro salvato.** I nomi utente (dei dettagli del match, dello stato di gioco e
   dello storico) passano dalla pagina allo script isolato e da lì al background, che li trasforma
   subito nella chiave e li scarta: mai in storage, bozze (ADR-0060), log, diagnostica.
2. **Mai fuori dal dispositivo:** i quattro campi sono tolti da ogni invio del sync dell'account (e
   conservati in locale quando un match torna dal sync), non esistono nello schema della telemetria
   (`z.strictObject`), non entrano in diagnostica né segnalazioni di bug. Nei backup restano id e
   rating; la chiave dell'avversario no (senza la chiave del dispositivo non vuol dire nulla).
3. **Avversario e io.** Nella pagina lo stato di gioco dà i nomi per posto; lo script isolato prende il
   posto dell'avversario e, tra i partecipanti del match, il nome che gli corrisponde (uguale, o
   prefisso del nome di gioco), quindi la chiave; il proprio nome serve solo a chiedere il proprio
   rating. Un bot (`isBot`, o i nomi "Forge AI" / "Bot (…)") non ha chiave.
4. **Doppioni.** Due salvataggi dello stesso `endstepMatchId` diventano uno (resta il più completo):
   copre anche il match finito prima di qualsiasi azione della scheda (ADR-0060), che ora si salva
   quando l'id è noto.
5. **Import dello storico** (su richiesta, dalla dashboard): apre la pagina Storico di endstep.cc; il
   tap legge le pagine che il client chiede e chiede le successive ripetendo la stessa richiesta col
   cursore (1 al secondo, intestazioni mai lette né spostate dalla pagina). Ogni riga: data, fine,
   formato, classificato, punteggio, risultato, mazzo (id di endstep), avversario (subito in chiave).
   Non si aggiunge una riga già importata, né il "gemello" di un match registrato (stesso avversario,
   stesso risultato, inizio entro 2 h, non uno finito prima dell'altro): a quello si completano i
   campi mancanti. Un match cancellato dal giocatore non torna (lapide locale con data, chiave e
   risultato). I match importati non hanno game: contano nei bilanci per match, non in play/draw,
   mulligan e carte.

**Conseguenze.** Il filtro della pagina ora fa passare nomi utente (verso lo script isolato e il
background, mai oltre) e legge un endpoint in più di endstep.cc (rating) e lo storico su richiesta.
Firefox: elaborazione solo locale, nessuna nuova `data_collection_permissions`. Privacy policy (5
lingue) e `privacy-by-design.md` aggiornate; da rivedere con il legale. Schema telemetria invariato.
Test: nessuno dei campi esce in sync, telemetria o backup (chiave), nessun nome in chiaro in storage.
