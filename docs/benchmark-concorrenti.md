# Benchmark concorrenti — tracker di partite per il client web compatibile

**Data:** 2026-12-08 · **Scopo:** garantire che il piano Free di TapLens copra il 100% delle funzioni dei
due concorrenti e le superi. Analisi in sola lettura: nessun codice dei concorrenti è stato eseguito,
installato o copiato nel repository.

| Concorrente | Versione analizzata | Licenza | Modello |
| --- | --- | --- | --- |
| **Endstep-Tracker** (`github.com/mcouzinet/Endstep-Tracker`) | v1.10.1, commit `68d472a` (2026-12-07) | MIT | Locale (`chrome.storage.local`), gratuito; sync cloud in sviluppo, escluso dalle build store |
| **MyDeckStats for Endstep** (MyDeckStats) | 0.2.8 (AMO, 2026-11-20) | All Rights Reserved | Cloud: invia ogni partita all'account MyDeckStats; account obbligatorio; statistiche solo sul sito |

> Il nome cercato, "Endstep Match Tracker", corrisponde al listing **MyDeckStats for Endstep** (la
> documentazione MyDeckStats lo chiama "Endstep match tracker"). Chrome Web Store: dati di utenti e
> rating non verificati (pagina dietro consenso Google); AMO: 16 utenti medi giornalieri, 0 recensioni.

## 1. Sintesi

1. **Oggi TapLens non registra partite.** Tutti i selettori di `GAME_SELECTORS` sono `null` (detector
   passivo), nessun codice di produzione invia `match:save`, non esistono storico, mazzi, export.
   Le funzioni promesse sulla landing ("Match detection", "Unlimited local history", statistiche per
   mazzo/archetipo) non sono raggiungibili dall'utente.
2. **Entrambi i concorrenti non leggono il DOM**: intercettano, in un content script `world: "MAIN"` a
   `document_start`, i frame **WebSocket** del server di gioco e alcune risposte **`fetch`** dell'API del
   sito. Il protocollo porta in modo strutturato tutto ciò che serve (seat, play/draw, mulligan,
   vincitore, motivo di fine, carte viste, sideboard), mentre il DOM non espone queste informazioni in
   modo stabile. Il nostro canary verifica solo la shell pubblica (`#root`, modulo Vite).
3. **La parità richiede di cambiare il punto di osservazione** (DOM → protocollo). È una decisione
   architetturale (nuova ADR), con impatti su privacy, contratto d'integrazione e canary: vedi §5.

## 2. Matrice funzionale

Legenda TapLens: ✅ disponibile · 🟡 logica di dominio presente ma non collegata alla UI · ❌ assente ·
📣 solo promessa sulla landing.

| Area | Funzione | Endstep-Tracker | MyDeckStats | TapLens oggi | Piano Free |
| --- | --- | --- | --- | --- | --- |
| Cattura | Registrazione automatica partite (Bo1/Bo3) | ✅ | ✅ | ❌ 📣 | Fase 1 |
| | Esito match e per game, motivo di fine (concede, vita, mill, timeout…) | ✅ | ✅ | 🟡 schema senza `endReason` | Fase 1 |
| | Play/draw, chi ha vinto il lancio | ✅ | ✅ | 🟡 `onThePlay` | Fase 1 |
| | Mulligan (entrambi i giocatori), mano tenuta | ✅ | ✅ (mano dalla 0.2.8) | ❌ | Fase 1 |
| | Turni, vita finale, durata | ✅ | — | ❌ | Fase 1 |
| | Carte avversarie viste (max copie per game), colori lanciati | ✅ | ✅ | 🟡 da DOM, selettori non mappati | Fase 1 |
| | Sideboard tra i game (main per game) | ✅ | ✅ | 🟡 `sideboardPlan` | Fase 1 |
| | Mazzo usato (lobby/queue), formato, ranked | ✅ | ✅ | ❌ | Fase 1 |
| | Draft/sealed (pool), Commander | ✅ | ✅ | ❌ | Fase 2 |
| | Partite vs IA escluse dalle statistiche | ✅ | ✅ | ❌ | Fase 1 |
| | Punteggio/rating ranked prima e dopo | ✅ | ✅ | ❌ | Fase 3 |
| | Tornei (round, bye, piazzamento) | ❌ | ✅ | ❌ | Fase 3 |
| | Solo la scheda che gioca registra (multi-tab) | ✅ | — | ❌ | Fase 1 |
| Storico | Elenco partite, dettaglio per game, timeline e log | ✅ | sul sito | 🟡 repository, nessuna UI | Fase 2 |
| | Filtri: mazzo, formato, periodo, ranked, archetipo, esito, ricerca testuale | ✅ | parziale (sito) | ❌ | Fase 2 |
| | Note, correzione archetipo/mazzo/formato per partita, eliminazione | ✅ | eliminazione | ❌ | Fase 2 |
| | Import dello storico del sito (`/history`) | ✅ | import JSON di Endstep-Tracker | ❌ | Fase 3 |
| Statistiche | Win rate globale, per mazzo, per archetipo avversario | ✅ | ✅ (sito) | 🟡 calcolate, UI mostra 4 tessere (sempre vuote) | Fase 2 |
| | Play vs draw, mulligan vs keep 7, game 1 vs post-sideboard | ✅ | — | 🟡 solo play/draw | Fase 2 |
| | Ultimi 20 risultati, andamento rating, filtro periodo | ✅ | parziale | ❌ | Fase 2 |
| | Tilt (dopo 2 sconfitte), sessioni | ✅ | — | ❌ | Fase 3 |
| | Terre in mano iniziale (0–1/2/3/4+) | ✅ | — | ❌ | Fase 3 |
| | Statistiche per carta (pescata/non pescata, giocata, gap) e per carta avversaria | ✅ | — | ❌ | Fase 3 |
| | Versioni della lista e confronto | ✅ | — | ❌ | Fase 3 |
| | Soglia minima di campione, tasso smussato | ✅ (n ≥ 10) | — | ❌ | Fase 2 |
| Mazzi | Mazzi appresi dal sito, unione mazzi, cambio formato | ✅ | collegamento per carte | 🟡 `DeckSchema` senza tabella | Fase 2 |
| | Import decklist da testo | ❌ | ❌ | ❌ 📣 | Fase 2 — **vantaggio** |
| Sideboard | Piano di sideboard abituale per archetipo | ✅ | — | ❌ 📣 (Pro) | Fase 2 |
| | Export piano (testo/CSV), guida PDF | testo/CSV | — | ❌ 📣 PDF | Fase 3 — **PDF è un vantaggio** |
| Archetipi | Stima archetipo avversario | ✅ Bayes su metagame pubblico | ✅ (server) | 🟡 3 firme Modern | Fase 2 |
| | Carte "spesso giocate, non ancora viste" | ✅ | — | ❌ | Fase 2 |
| Overlay | Si riduce a icona, non ruba il focus, non blocca le scorciatoie | ✅ | ❌ nessun overlay | ✅ | — |
| | Tracker della libreria con probabilità di pescata | ✅ | ❌ | 🟡 matematica pronta, libreria vuota | Fase 2 |
| | Schermata tra i game (avversario, precedenti, piano di side) | ✅ | ❌ | ❌ | Fase 2 |
| | Overlay trascinabile | ✅ | ❌ | ❌ | Fase 3 |
| Export | Backup JSON + import con merge | ✅ | ❌ | ❌ | Fase 2 |
| | CSV per game (anti formula-injection) | ✅ | ❌ | ❌ | Fase 2 |
| | Immagine "condividi statistiche" | ✅ | ❌ | ❌ | Fase 3 |
| Piattaforme | Chrome/Edge/Firefox (anche Android) | ✅ + Safari | ✅ | ✅ (no Safari) | — |
| Lingue | | 7 (en fr es de it pt-BR pt-PT) | en | 5 | valutare pt |

**Dove TapLens è già o sarà superiore:** IndexedDB con schema versionato e validazione Zod a ogni
confine (loro: `chrome.storage` non tipizzato); telemetria anonima a contratto rivisto (MyDeckStats
invia nomi avversari al cloud); overlay accessibile (ARIA, tastiera, reduced motion) e testato con axe;
import decklist da testo e guida PDF (nessuno dei due li ha); statistiche nel prodotto senza account.

## 3. Come i concorrenti rilevano le partite (protocollo osservato)

Fonte: codice MIT di Endstep-Tracker (`hook.js`, `tracker.js`, test) e pacchetto 0.2.8 di MyDeckStats
letto come testo. Fatti, non codice: nessun file è stato copiato. **Da verificare** su una sessione
reale prima di qualsiasi implementazione (vedi §5).

### 3.1 Iniezione

- Content script `world: "MAIN"`, `run_at: document_start`, match `https://endstep.cc/*`.
- `window.WebSocket` avvolto in un `Proxy` del costruttore: listener `message` passivo; filtro sui primi
  64 caratteri del frame (il server mette `type` per primo):
  `GAME_STATE`, `GAME_DELTA`, `GAME_EVENT`, `GAME_OVER`, `GAME_GONE`, `MATCH_STATUS`, `ATTACH`,
  `LOBBY_UPDATE`. In uscita (`send`) solo `GAME_ACTION` per capire "questa scheda sta giocando" e la
  risposta al sideboard (`SIDEBOARD_SUBMIT` / `DECLINE`).
- `window.fetch` avvolto (non XHR), risposte lette con `res.clone().json()`:
  `GET /api/matches/<uuid>` (whitelist: `id, lobbyId, format, formatId, ranked, gamesPerMatch,
  participants[{username,isBot}], myDeck`), `POST /api/matches/<uuid>/deck` (pool limited),
  `GET /api/decks`, `GET /api/decks/<uuid>`, `GET /api/me/matches` (storico paginato, `nextCursor`),
  `GET /api/ranked/players?username=`, `GET /api/tournaments/<id>` (MyDeckStats).
- Relay MAIN → ISOLATED con `window.postMessage(..., location.origin)`; il content script verifica
  `e.source === window` e valida gli id.
- **Privacy:** la risposta di `/api/matches/<id>` contiene un'impronta dello stato lato server che
  include la **mano nascosta dell'avversario** (`stateHash`, `player2.hand`). Entrambi la scartano con
  una whitelist. Per noi: whitelist obbligatoria e test che la verifichi.

### 3.2 Messaggi

Envelope: `type`, `matchId` (o `payload.matchId`), `viewerSeat`, `seq`, `timestamp`,
`protocolVersion`, `payload`.

- `GAME_STATE` / `GAME_OVER`: `players[] {id, name, life, hand[], battlefield[], graveyard[], exile[],
  commandZone[], handSize, librarySize}`, `turnNumber` (stringa), `phase`, `activePlayerId`, `status`
  (`ACTIVE`|`COMPLETE`), `winnerId`, `gameType` (`Constructed`|`DuelCommander`), `matchScore
  {winsBySeat[], gameNumber, gamesPlayed, gamesPerMatch, isMatchOver}`, `pendingAction`, `stack[]`.
  Carte: `{id, name, ownerId, controllerId, faceDown, isToken, isCommander, color, types, …}`; le carte
  nascoste arrivano come `name: "Hidden card"`.
- `GAME_DELTA`: `payload.baseSeq`, `patch.state`, `patch.players[{i,…}]`; si applica solo se
  `baseSeq` coincide, altrimenti si attende il prossimo `GAME_STATE` completo.
- `GAME_EVENT` (`payload.type`): `GAME_STARTED {playerIndex, tossPlayerIndex}`, `TURN_BEGAN`,
  `MULLIGAN`, `HAND_SETTLED {mulligans, amount}`, `PLAYER_LIFE_CHANGED {oldValue,newValue}`,
  `CARD_ZONE_CHANGE {fromZone,toZone}`, `CARD_REVEALED {cardNames[],cardIds[]}`, `SPELL_CAST`,
  `LAND_PLAYED`, `ABILITY_ACTIVATED`, `TRIGGER_FIRED`, `PLAYER_DAMAGED`,
  `GAME_OUTCOME {playerIndex (null = patta), endReason, turnNumber}`. Motivi di fine osservati:
  `concede`, `conceded`, `life`, `lifeZero`, `milled`, `decked`, `poison`, `timeout`, `draw`.
- Prompt di sideboard: `pendingAction {type:'CHOOSE_CARDS', contextType:'sideboard', cardOptions[],
  sideboardState {mainCount, mode, self, opponent}}` — le prime `mainCount` opzioni sono il main attuale.
- `LOBBY_UPDATE`: `config.seatDecks {user_id: deckId}`, `seats[{user_id, username, seat_number}]`.
- `GAME_GONE`: partita abbandonata. `ATTACH`: bundle di frame rigiocati alla riconnessione.

### 3.3 Regole di interpretazione

- **Io vs avversario:** `viewerSeat` numerico ≥ 0 (altrimenti spettatore: ignorare).
- **Esito:** `winnerId` → vincitore dell'ultimo game → leader di `matchScore`; per game da
  `GAME_OUTCOME`, con fallback sull'incremento di `winsBySeat`.
- **Raggruppamento:** un record per `matchId`; il numero di game da `matchScore.gameNumber`; i
  `sequenceNumber` ripartono a ogni game; gestire lo stato del game 2 che arriva prima
  dell'`GAME_OUTCOME` del game 1.
- **Formato:** `formatId` (se non `casual`) → `DuelCommander` → `format` (se non `constructed`).
- **Mazzo:** `lobby.config.seatDecks` del mio seat → ultimo `deckId` inviato in un POST (≤ 6 h).
- **Robustezza:** dedup degli eventi per sequenza; buffer di replay nel mondo MAIN per sopravvivere al
  reload dell'estensione; scrittura con debounce e flush su `pagehide`; `try/catch` totale nel hook
  ("mai rompere il sito"); il risultato di `fetch` nativo restituito intatto.

### 3.4 Archetipi

Endstep-Tracker usa l'**API metagame pubblica** del sito (`/api/metagame/v1/formats`,
`/{format}/decks`, `/{format}/decks/{slug}/cards`, limite 300 richieste/min) con un classificatore
naive Bayes (confidenza ≥ 60%, ≥ 2 carte non base viste) e cache di 7 giorni. È la fonte naturale per
sostituire le nostre 3 firme seed senza backend (e senza dati utente).

## 4. Dati che non devono mai entrare in TapLens

Mano nascosta / `stateHash`, chat, amici, decisioni di gioco dell'avversario. Gli **username** (miei e
dell'avversario) restano **solo in locale** e non entrano mai nella telemetria (contratto invariato:
`packages/shared/src/schemas/telemetry.ts`). Va aggiornata l'informativa privacy (5 lingue) quando la
cattura registrerà i nomi avversari in locale.

## 5. Decisioni necessarie prima dello sviluppo

1. **ADR "rilevamento via protocollo"**: content script MAIN-world che osserva WebSocket/`fetch` in
   sola lettura, al posto (o accanto) del `MatchDetector` DOM. Il parser del protocollo resta puro in
   `packages/shared` (Zod per ogni tipo di frame, `z.looseObject` per tollerare campi nuovi), con
   fixture registrate da sessioni reali e test di regressione. Senza mapping valido → passivo, come oggi.
2. **Revisione legale**: lettura del traffico del sito tramite hook (oggi già prassi di entrambi i
   concorrenti, ma i termini del sito vanno verificati — `docs/legal-review.md`).
3. **Canary**: aggiungere controlli read-only non autenticati sulle forme pubbliche (API metagame) e un
   test di contratto sulle fixture di protocollo; il protocollo di gioco richiede una sessione, quindi va
   ricampionato manualmente con la skill `endstep-contract`.
4. **Licenza:** oggi nessun codice è stato riusato. Se in futuro si porta codice di Endstep-Tracker,
   includere la nota di copyright MIT in un file `THIRD_PARTY_NOTICES`. Il codice MyDeckStats non è
   riutilizzabile (All Rights Reserved).

## 6. Piano a fasi (tutto Free, entro i budget attuali)

Vincoli: estensione ≤ 110 KB gzip per file e ≤ 260 KB totali (oggi ≈ 216 KB: margine ≈ 44 KB),
coverage ≥ 85/80, detector p99 < 5 ms. Le pagine pesanti (storico, statistiche) vanno in una **pagina
estensione separata** caricata on demand, non nel content script.

- **Fase 1 — Cattura (prerequisito di tutto):** hook MAIN-world + parser puro + schema `Match` v2
  (Dexie `.version(2)`: `endReason`, mulligan, turni, mano tenuta, mazzo/formato/ranked, `vsAI`),
  registrazione solo dalla scheda che gioca, badge REC.
- **Fase 2 — Storico e statistiche:** pagina "Le mie partite" (filtri, dettaglio, note, correzioni,
  eliminazione), statistiche per mazzo/formato/archetipo, play/draw, mulligan, game 1 vs post-side,
  ultimi 20; tabella `decks`, import decklist da testo; piano di side abituale; archetipi da API
  metagame; overlay con libreria e schermata tra i game; backup JSON e CSV.
- **Fase 3 — Oltre la parità:** statistiche per carta e per carta avversaria, versioni della lista,
  terre iniziali, tilt/sessioni, rating ranked, tornei, import dello storico del sito, guida PDF,
  immagine condivisibile, overlay trascinabile.
