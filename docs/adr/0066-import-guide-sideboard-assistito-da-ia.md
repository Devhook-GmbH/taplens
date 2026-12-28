# ADR-0066 — Import delle guide di sideboard assistito da IA, senza rete

**Stato:** accettata · 2026-12-28. Estende ADR-0036 (vista Sideboard) e ADR-0064 (schede della vista).

**Contesto.** Inserire a mano una guida di 10–15 matchup da un articolo, un post su Discord o la
trascrizione di un video è lento e porta errori (nomi di carte, quantità, archetipi). TapLens è
local-first: niente account obbligatorio, niente backend per i dati di gioco, nessuna chiave API.
Un'integrazione MCP o una chiamata a un modello richiederebbero rete, chiavi e costi.

**Decisione.**
1. Terza scheda della vista Sideboard, **Import con IA**, tra Guide e Mazzi avversari: in alto uno
   stepper in quattro passi con frecce (copia il prompt → chiedi alla tua IA → incolla la risposta →
   controlla e importa), con il passo corrente evidenziato (`aria-current="step"`). Sotto, formato e
   **un solo mazzo** (lo stesso selettore delle Guide, `DeckScope`).
2. **Copia prompt per l'IA**: il prompt (`guideImportPrompt`, in `packages/shared`) contiene la lista
   attuale del mazzo (revisione corrente) e il sideboard, i nomi degli archetipi del suo formato
   (catalogo e nomi personali), le regole e lo schema di uscita
   `{"deck","matchups":[{"opponent","in":[{"name","count"}],"out":[…],"notes"}]}`. È in inglese per
   ogni assistente; le note tornano nella lingua dell'interfaccia. Se il browser blocca gli appunti il
   prompt resta leggibile e copiabile a mano.
3. La risposta incollata è **input non fidato**: al massimo 100 000 caratteri, il JSON viene cercato
   in un blocco ``` o tra le frasi con una scansione lineare (nessuna regex), letto con `JSON.parse`
   (mai valutato), validato con Zod (chiavi sconosciute scartate, `__proto__` incluso; limiti dello
   schema delle guide). Virgolette tipografiche e virgole finali si correggono solo se il testo non si
   legge così com'è, e l'anteprima lo dice. Ogni errore ha un messaggio con il rimedio: niente JSON,
   risposta troncata, sintassi (riga e colonna), schema (percorsi come `matchups[2].in[0].count`).
4. **Anteprima e conferma**, matchup per matchup, prima di qualsiasi scrittura. Carte confrontate con
   il mazzo (per faccia e grafia, `cardFaceKeys`) e riscritte con il nome del mazzo: «in» solo dal
   sideboard, «out» solo dalla lista attuale, entro le copie disponibili. Una carta sconosciuta, dal
   lato sbagliato o in troppe copie blocca quel matchup (gli altri si importano). Uno sbilanciamento
   in/out è un avviso, come nell'editor. Avversario: corrispondenza esatta (nome, id, coppie di colori
   come «UR» = Izzet) o una sola corrispondenza vicina da controllare; mai una scelta tra più
   candidati. Senza corrispondenza il giocatore sceglie un archetipo del formato o crea un nuovo nome
   di mazzo avversario (ADR-0055), oppure salta la riga. Una guida già salvata per quel matchup si
   mostra accanto e si sostituisce solo spuntandola; una identica risulta «Già salvata». Se la
   risposta nomina un altro mazzo, un avviso.
5. Cambiare mazzo azzera anteprima, risposta e stato della copia. La conferma invia
   `guide:import { deckId, guides }`: il background ricontrolla tutto (mazzo indicato solo da
   `deckId`, archetipi esistenti del formato del mazzo e mai «Altro», nessun duplicato, carte esatte
   del mazzo entro le copie) e salva **tutto o niente** in una transazione Dexie (`saveMany`), che
   sostituisce la guida esistente dello stesso mazzo × archetipo mantenendone l'id.

**Privacy.** Nessuna richiesta di rete e nessuna chiave: TapLens scrive negli appunti solo il prompt
(lista del mazzo e nomi pubblici di archetipi) e legge solo il testo incollato. Cosa il giocatore
invia al suo assistente è una sua scelta. Nessun nuovo dato salvato oltre alle guide; nessuna
telemetria. Le note sono mostrate solo come testo.

**Alternative scartate.**
- *Integrazione MCP o API di un modello*: rete, chiavi, costi e un backend da mantenere.
- *Parser di testo libero per le guide*: i formati degli articoli sono troppo vari; il lavoro di
  interpretazione lo fa l'assistente, TapLens verifica.
- *Scarto silenzioso delle carte non valide*: salverebbe un piano diverso da quello che il giocatore
  ha visto.
- *Prompt come risorsa statica caricata a richiesta*: non conterebbe nel budget JS, ma è parte del
  contratto con lo schema e va versionato e testato con il codice.

**Conseguenze.** +11,5 KB di JS dell'estensione misurati localmente (346,0 KB Chrome / 345,3 KB
Firefox; main 334,5 / 333,9 KB):

| Parte                                           | Δ gzip   | Cosa                                                              |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------- |
| Chunk condiviso delle pagine (dizionari)        | +5,4 KB  | ≈ 58 stringhe in cinque lingue: stepper, errori con rimedio, stati |
| Dashboard                                       | +3,1 KB  | pannello di import, selettore formato/mazzo condiviso con Guide   |
| Chunk `stats` delle pagine                      | ≈ +2,6 KB | prompt, parser del JSON incollato e schema Zod, abbinamenti       |
| Background                                      | +0,4 KB  | ricontrollo di `guide:import`, salvataggio in una transazione     |

Prima di alzare il budget sono state unite tre stringhe ridondanti; il CSS è invariato (solo classi già
esistenti, foglio della dashboard 9 202 B). Budget JS totale dell'estensione alzato da 335 a 350 KB
per Chrome e Firefox (decisione del titolare, 2026-12-28), con margine per i valori d'ambiente di CI;
limite per file invariato.
