# ADR-0055 — «Altro…» nel selettore in partita e gestione dei nomi di mazzo avversario

**Stato:** accettata · 2026-12-18 (estende ADR-0045 e modifica l'alternativa scartata «"Altro" anche
nella correzione in partita» di ADR-0033; implementata: `packages/shared/src/domain/custom-archetypes.ts`,
`packages/ui/src/overlay/Overlay.tsx`, `apps/extension/src/entrypoints/endstep.content/OverlayApp.tsx`,
`apps/extension/src/entrypoints/background.ts`, `apps/extension/src/lib/metagame/custom-archetype-service.ts`,
`apps/extension/src/entrypoints/dashboard/CustomArchetypesSection.tsx` e i dizionari)

**Contesto.** Tra il game 1 e il game 2 di un match Pioneer il giocatore affrontava un mazzo non in
elenco (rampa con Cleansing Wildfire, Irencrag Feat e Ugin). Il nome si poteva dare solo nella domanda
di fine match (ADR-0045): durante il sideboard l'unica scelta era un archetipo sbagliato («Rakdos
Midrange»), e il piano di sideboard finiva salvato sotto quel nome. I nomi salvati non si potevano
né rinominare né eliminare.

**Decisione.**
1. **«Altro…» sempre nel selettore AVVERSARIO in partita**, come ultima voce, in ogni formato (anche
   quando il catalogo non ha archetipi per quel formato). Sceglierlo apre sotto il selettore un campo
   «Nome del mazzo» con il focus; Invio salva, Esc (o un'altra scelta nel selettore) annulla e il
   focus torna al selettore.
2. Il nome passa dallo stesso messaggio di ADR-0045 (`archetypes:add-custom`), nel formato del match
   (quello noto all'overlay, altrimenti quello stimato dalle carte, altrimenti «other»), e diventa
   subito l'archetipo scelto per il match (`choose`): il piano mostrato, gli scambi osservati
   (ADR-0037) e la partita salvata usano quell'id.
3. **Niente doppioni banali.** Due nomi sono lo stesso mazzo, nello stesso formato, se coincidono a
   meno di maiuscole, spazi, accenti e tipi di trattino (`customNameKey`). Vale per i nuovi nomi
   (anche quelli uguali a un archetipo del catalogo) e per le rinomine.
4. **Gestione nella dashboard** (Impostazioni → «Nomi dei mazzi avversari»; dal 2026-12-26 nella vista
   Sideboard, scheda «Mazzi avversari», ADR-0064), per formato, con il
   numero di partite:
   - *Rinomina*: stesso id, quindi partite, guide e scambi imparati seguono il nuovo nome. Un nome già
     usato da un altro archetipo dello stesso formato è rifiutato con un messaggio.
   - *Elimina*, dopo una conferma in linea che dice quante partite passano ad «Altro»: le partite
     vanno ad «Altro» (mai un id senza nome), le guide di quel matchup vengono eliminate, gli scambi
     in corso contro quel mazzo dimenticati; il nome sparisce per ultimo. Il focus va al titolo della
     sezione.

**Privacy.** Nessun dato nuovo, nessuna richiesta di rete: i nomi restano in `archetypes.custom.v1`
sul dispositivo; le partite portano solo l'id `custom:<formato>:<casuale>`. Telemetria e suo schema
invariati (un id locale non genera eventi, ADR-0045). Con il sync dell'account le partite spostate ad
«Altro» e le guide eliminate seguono come ogni altra modifica.

**Alternative scartate.**
- *Unire due nomi in una rinomina* (rinominare A con il nome di B): sposterebbe partite e guide di
  due matchup, con conflitti tra guide dello stesso mazzo; non richiesto. Il rifiuto lo evita.
- *Lasciare le partite con l'id di un nome eliminato*: la dashboard mostrerebbe l'id grezzo.

**Conseguenze.** +~2,4 KB di JS dell'estensione (dashboard, stringhe in cinque lingue, background,
script in partita +357 B): il totale supera i 304 KB del budget, da rivedere con il titolare.
