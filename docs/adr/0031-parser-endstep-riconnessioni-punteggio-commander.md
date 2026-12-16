# ADR-0031 — Parser endstep.cc: riconnessioni, punteggio di riserva, ingresso a partita in corso, nomi normalizzati, Commander

**Stato:** accettata · 2026-12-16 (implementata: `packages/shared/src/endstep/{protocol,tracker,own-library,bridge,contract}.ts`,
`domain/match-session.ts` osservazione `score`, `metagame/card-key.ts` `cardFaceKeys`,
`apps/extension/src/lib/tap/websocket-tap.ts`; contratto `2026.12.16.1`)

**Contesto.** Confronto con `mcouzinet/Endstep-Tracker` (MIT, commit `13a5cb6`, sola lettura,
nessun codice copiato): il tracker di riferimento gestisce cinque casi che il nostro parser perdeva.
1. Un `GAME_OUTCOME` perso (ricarica, riconnessione) lasciava il game senza risultato: una Bo3 poteva
   essere salvata con un risultato sbagliato (1-1 «pareggio» invece di 1-2).
2. Dopo una riconnessione il server rimanda gli eventi persi in un frame `ATTACH`
   (`payload.frames`), che ignoravamo. Rielaborarli senza controllo avrebbe contato due volte lanci,
   rivelazioni e risultati, o riaperto un game già finito.
3. Entrando (o ricaricando) a partita in corso non leggevamo le carte già nelle zone pubbliche
   dell'avversario, né il suo comandante.
4. Le carte del giocatore erano confrontate con la lista per nome esatto: «Fire // Ice» contro «Fire»,
   una carta trasformata mostrata con il retro, accenti o maiuscole diversi davano un falso
   «mazzo non corrispondente» e niente probabilità.
5. In Commander il comandante sta nella zona di comando, che non contavamo: 99 carte viste contro una
   lista di 100, quindi niente probabilità.

**Decisione.**
1. **Punteggio di riserva.** Ogni stato completo porta il punteggio (`winsBySeat`). `MatchSession`
   riceve il punteggio dal lato del giocatore (`score`: vinte, perse, partita finita) e lo confronta
   con i game già decisi. Un aumento non spiegato assegna il risultato al game più vecchio ancora senza
   esito. Non indovina mai: se il punteggio scende (altra partita) o salgono entrambi i lati insieme,
   il punteggio diventa solo il nuovo riferimento. Se il client dice che la partita è finita, il
   risultato è il suo, che conta anche i game giocati prima di entrare. Limite: un pareggio non
   cambia il punteggio, quindi l'esito perso di un game pari non si recupera.
2. **Riconnessioni.** I frame di un `ATTACH` vengono proiettati uno per uno, con la versione del
   protocollo ereditata dal pacchetto. Un `ReplayGuard` per partita (percorso del socket, condiviso
   tra i socket della stessa partita) scarta gli eventi con `sequenceNumber` non superiore all'ultimo
   visto nel game. La numerazione riparte a ogni game (nuovo numero di game, `GAME_STARTED` dopo un
   esito) e a ogni partita (meno vittorie). Le rivelazioni (numeri «hash» ≥ 1e12) e gli eventi senza
   numero passano sempre: sono idempotenti. Il tracker non riapre mai un game già concluso
   (`settled`). Il tap divide le proiezioni lunghe in buste da 20 messaggi.
3. **Ingresso a partita in corso.** Ogni stato completo produce un messaggio `board` per proprietario:
   le carte nelle zone pubbliche (campo, cimitero, esilio, magie in pila, comandanti marcati
   `isCommander`). Sono escluse pedine, copie, emblemi, oggetti-effetto della zona di comando, carte a
   faccia in giù, abilità in pila e mani. Il tracker li registra come carte giocate, una volta per game.
4. **Nomi normalizzati.** `cardFaceKeys` ripiega accenti, trattini, virgolette e maiuscole e separa le
   facce (`//` o `/`). Ogni carta del giocatore conserva il nome con cui è stata vista la prima volta
   nel game (una carta trasformata resta il suo fronte). Le voci della lista vincono sul proprio nome
   esatto prima che sulle facce altrui. Una carta che la lista non contiene è ancora una discrepanza.
5. **Zona di comando.** Le carte proprie nella zona di comando (`command`) sono fuori dalla libreria.
   Se la lista non contiene il comandante (99 carte), viene aggiunto per il calcolo. La dimensione
   del mazzo vista (100) riconosce Commander.

**Forme dedotte.** `ATTACH`, `sequenceNumber`, `commandZone`/`isCommander` e le voci della pila con
`sourceCard`/`isAbility` non sono nelle nostre catture. Sono lette dal tracker di riferimento e
dichiarate nel contratto: il canary e una sessione dal vivo devono confermarle. Se mancano, il
comportamento è quello di prima (nessun evento scartato, nessuna carta in più).

**Privacy.** Nessun dato nuovo lascia il dispositivo e la telemetria è invariata. `board` porta solo
nomi di carte in zone visibili a entrambi i giocatori, come già `card-public`. Mani e librerie
restano escluse.

**Conseguenze.** Il budget JS dell'estensione passa da 278 a 282 KB (279,2 KB Chrome, 279,4 KB
Firefox misurati in locale). Lo script in partita è a 109,0 KB sul limite di 110 KB per file.
