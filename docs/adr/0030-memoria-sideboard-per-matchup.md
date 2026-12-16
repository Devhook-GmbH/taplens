# ADR-0030 — Memoria di sideboard per matchup: (mazzo, formato, archetipo), ultima scelta

**Stato:** accettata · 2026-12-15, rivista il 2026-12-16 (identità persistente del mazzo, punti 2, 5
e 6). Modifica il punto 5 di ADR-0025. Implementata:
`packages/shared/src/domain/{deck-identity,deck-fingerprint,deck-sync,sideboard-learning,client-deck}.ts`,
`metagame/catalogue.ts` `archetypeFormat`, `endstep/{contract,bridge}.ts`,
`apps/extension/src/lib/tap/fetch-tap.ts`, `lib/decks/client-deck-service.ts`,
`lib/tracking/endstep-tracking.ts` (`choose`, mazzo selezionato), `entrypoints/endstep.content/OverlayApp.tsx`

**Contesto.** Il pannello «I tuoi ultimi cambi contro {archetipo}» (ADR-0025) aveva tre lacune:
- mescolava i mazzi della stessa *famiglia*, cioè dello stesso archetipo: i cambi di «Flicker v2»
  comparivano giocando «Flicker»;
- non controllava il formato in modo esplicito;
- mostrava una maggioranza sulle ultime 5 partite, quindi una nuova scelta compariva solo dopo 2-3
  partite, nonostante il titolo dica «ultimi cambi».

Una correzione dell'archetipo fatta in partita, poi, si perdeva se la domanda di fine partita veniva
ignorata o chiusa. La partita finiva così sotto la stima che il giocatore aveva appena corretto.

Riletto `mcouzinet/Endstep-Tracker` (MIT, commit `68d472a`, sola lettura, nessun codice copiato).
`sidePlan` è lo stesso algoritmo di ADR-0025.

**Revisione del 2026-12-16.** Sul client il mazzo è un oggetto persistente, con un suo id e un suo
nome. Modificarlo, anche cambiando 8 o più carte, non lo rende un altro mazzo. La prima versione
legava invece la memoria all'**impronta** delle carte, e quindi la perdeva proprio in quel caso:
- 8 carte cambiate sono 16 copie, oltre il limite di 15 della riconciliazione per lista (ADR-0025),
  quindi la partita finiva su un mazzo locale nuovo, senza memoria;
- un cambio troppo grande per una revisione staccava il vecchio mazzo dal client.

Riletto `mcouzinet/Endstep-Tracker` (commit `b977397`): lega la partita all'**id del mazzo** che il
giocatore sceglie per sedersi, mettersi in coda o giocare una quick-play, letto dal corpo di quella
richiesta. Ripiega sul nome attuale del mazzo e sul formato. Adottiamo l'id (punto 5), non il nome:
un mazzo rinominato si spezzerebbe e due mazzi possono avere lo stesso nome.

**Decisione.**
1. **Chiave stretta.** Una partita passata conta solo se coincidono tutte e tre le dimensioni:
   - **mazzo**: lo stesso mazzo secondo il punto 2, mai altri mazzi dell'archetipo;
   - **formato**: `match.format` uguale; `other` (sconosciuto) non coincide mai;
   - **archetipo avversario**: quello impostato dal giocatore, altrimenti una stima con fiducia ≥ 0,5.

   Il formato è quello dell'archetipo nel catalogo in uso (gli id sono unici tra i formati),
   altrimenti quello del mazzo.
2. **Identità del mazzo** (`deckIdentity`, `sameDeckIds`).
   - **Mazzo del client** (`external`): è il mazzo del client. Comprende tutti i mazzi locali mai
     legati allo stesso id del client, a prescindere dalle carte. Le modifiche restano revisioni
     dello stesso mazzo locale. Un cambio troppo grande per una revisione continua in un nuovo
     mazzo locale. Il vecchio conserva il legame ed è marcato `supersededBy`: resta nello storico ma
     non è più candidato e non segue più il client (`linkedDeck`). Due mazzi diversi del client
     restano separati anche con le stesse identiche carte.
   - **Mazzo che il client non ha mai nominato** (importato, rilevato): non ha un id persistente.
     Comprende sé stesso e le sue copie non legate con la stessa **impronta** (`deckFingerprint`:
     formato, main e sideboard, carte sotto `cardKey`, copie sommate, ordine fisso).

   Senza l'id del client, la riconciliazione per lista (ADR-0025, punto 2) resta com'era. A parità
   di main vince il mazzo con la stessa sideboard, poi quello dello stesso formato, poi il più
   recente.
3. **Ultima scelta.** Il piano è l'ultimo game con cambi reali della partita più recente del matchup.
   Ogni game registra già il diff rispetto al main di gara 1. Tenere il mazzo invariato (`DECLINE`)
   non è una scelta e viene saltato. Una nuova scelta sostituisce il piano appena la partita è
   salvata. Per ogni cambio si conserva anche in quante partite del matchup è stato fatto.
4. **Correzione in partita conservata.** La scelta dell'archetipo nell'overlay arriva al tracking
   (`choose`) e viene salvata nella partita (`opponentArchetypeId`) a fine match, senza conferma.
   La telemetria parte ancora solo da `confirm`, quindi il contratto non cambia. Una nuova partita
   azzera la scelta.

   Correggere l'archetipo di una partita (in partita o dopo) la sposta di matchup. La memoria si
   ricalcola dallo storico e non è una copia separata, quindi non può restare indietro.

5. **Il mazzo scelto sul client decide** (`deck-selected`, `externalId`).
   - **Cosa legge la pagina:** quando il giocatore si siede, entra in coda o gioca una quick-play,
     il tap legge dal corpo della richiesta solo l'id `deckId` del mazzo scelto (`selectedDeck`).
     La richiesta deve essere della stessa origine, diversa da GET, con un corpo JSON di al massimo
     4096 caratteri, e mai sulle rotte di gestione di mazzi e cartelle. L'id deve avere la forma
     UUID. Il resto del corpo (per esempio la password di una lobby) non viene letto né conservato.
   - **Durata:** lo script isolato tiene l'id per 6 ore, come il riferimento.
   - **Alla cattura del mazzo del client** decide il mazzo locale che segue quell'id. La lista
     giocata è:
     - la sua lista attuale, la lista base o una revisione nota;
     - altrimenti una nuova revisione, senza i limiti di 15 copie e del 75% di sovrapposizione;
     - altrimenti, per un cambio troppo grande, un nuovo mazzo che lo sostituisce.
   - **Sideboard:** segue quella del client.
   - **Esclusioni:** un mazzo legato a un altro id del client non è mai candidato.
   - **Mazzo locale non ancora presente** (mazzi salvati non ancora letti): il mazzo si trova per
     lista e viene legato a quell'id.

   Anche la sincronizzazione dei mazzi salvati (ADR-0022) ora conserva il legame del mazzo
   sostituito.
6. **Il piano si adatta al mazzo di oggi.** «I tuoi ultimi cambi» mostra:
   - una carta da far entrare solo se è ancora in sideboard;
   - una carta da far uscire solo se è ancora nel main;
   - per ciascuna, al massimo le copie presenti, confrontate su ogni faccia (`Fire // Ice` è `Fire`).

   Se non resta niente, il pannello non compare. Una lista vuota (sconosciuta) non filtra il suo
   lato. La guida scritta a mano è quella del mazzo locale, altrimenti la più recente dello stesso
   mazzo.

**Alternative scartate.**
- Un indice separato in `chrome.storage.local` per (mazzo, formato, archetipo): duplicherebbe lo
  storico in IndexedDB (ADR-0025) e diventerebbe vecchio quando il giocatore corregge un archetipo.
- Pesare la maggioranza per recenza: il risultato è meno prevedibile di «l'ultima volta hai fatto
  questo».
- La famiglia come ripiego: viola la chiave stretta.
- Il nome del mazzo come identità (riferimento): un mazzo rinominato si spezzerebbe e due mazzi
  possono avere lo stesso nome. L'id del client è stabile.
- Leggere il mazzo dalla lobby (`seatDecks` per utente): richiederebbe id utente e nomi dei
  giocatori, che il tap non legge mai.
- Alzare il limite di 15 copie della riconciliazione per lista: due mazzi diversi con molte carte in
  comune finirebbero uniti.

**Privacy.** Nessuna richiesta nuova e nessun dato che lasci il dispositivo. Di un corpo di richiesta
del giocatore il tap legge solo l'id del proprio mazzo scelto, che i mazzi salvati letti da ADR-0022
contengono già. Intestazioni, password, partecipanti e il resto del corpo non attraversano mai il
bridge (test dedicati). Telemetria invariata. Il contratto (`CONTRACT_VERSION` `2026.12.16.2`)
documenta la lettura.

**Conseguenze.**
- Chi ha più mazzi dello stesso archetipo vede meno piani (solo quelli del mazzo in uso), finché non
  gioca quel matchup con quel mazzo.
- Modificare un mazzo sul client non azzera più la sua memoria. Un piano che cita carte tolte nel
  frattempo si riduce a quelle rimaste.
- Le guide scritte a mano (dashboard) restano per (mazzo, archetipo), sono già separate per formato
  tramite l'id dell'archetipo e seguono il mazzo sostituito.
- Lo schema `Deck` ha il campo facoltativo `supersededBy`: le righe esistenti restano valide, senza
  migrazione Dexie.
- I mazzi staccati da un cambio grande prima di questa revisione restano staccati: lo storico non
  dice più a quale mazzo del client appartenevano.
- Forma dedotta dal riferimento, non ancora dalla nostra cattura: il canary e una sessione reale
  devono confermare `deckId` nel corpo della richiesta. Se manca, il comportamento resta quello per
  lista.
