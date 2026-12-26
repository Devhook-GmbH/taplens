# ADR-0064 — Nomi dei mazzi avversari nella vista Sideboard; conteggi al singolare

**Stato:** accettata · 2026-12-26. Modifica il punto 4 di ADR-0055 (dove si gestiscono i nomi); estende
ADR-0036 (vista Sideboard).

**Contesto.** I nomi dati ai mazzi avversari non in elenco (ADR-0055) stavano in Impostazioni, accanto
a tema, lingua, privacy e backup: sono dati di gioco, non preferenze, e chi li cerca pensa agli
avversari, cioè alle guide di sideboard. La vista Sideboard ripeteva lo stesso suggerimento nel
sottotitolo e nella prima scheda, e ogni riga della tabella dei piani aveva due pulsanti con l'intera
frase ("Modifica la guida contro Burn"). Inoltre ogni conteggio diceva "1 partite" ("1 matches").

**Decisione.**
1. La vista Sideboard ha due schede (`tablist` con frecce, Home e Fine): **Guide** (la vista di
   ADR-0036, invariata nel funzionamento) e **Mazzi avversari** (la sezione di ADR-0055, spostata da
   Impostazioni). Si apre su Guide; il link "Modifica la guida" dal dettaglio di un mazzo apre sempre
   Guide. Senza l'API dei nomi (build o test che non la passano), solo le guide, senza schede.
   Impostazioni torna a contenere solo tema, lingua, privacy, account e dati.
2. Nella scheda Mazzi avversari i nomi sono raggruppati per formato (un titolo per formato, liste
   etichettate), con il numero di partite sotto il nome. Un nome che nessuna partita usa più dice
   «Ancora nessuna partita» e la conferma di eliminazione non parla di partite spostate.
3. Tabella dei piani: pulsanti brevi e visibili («Modifica», «Elimina»); il nome accessibile resta la
   frase completa con il matchup (il testo visibile è contenuto nel nome, WCAG 2.5.3, in tutte e cinque
   le lingue). Il sottotitolo della vista descrive entrambe le schede.
4. Conteggi: `plural()` in `@taplens/shared/i18n` sceglie la forma con `Intl.PluralRules` (categoria
   CLDR «one», altrimenti la forma plurale: in francese anche 0 è singolare). Ogni stringa con un
   conteggio di partite o mazzi ha la sua forma `…One` nei cinque dizionari.

**Privacy.** Nessun dato nuovo, nessuna richiesta di rete: cambia solo dove si mostrano i nomi, che
restano in `archetypes.custom.v1` sul dispositivo.

**Alternative scartate.**
- *Nomi in fondo alla vista Sideboard, senza schede*: sotto l'editor dei piani, lontani e facili da non
  vedere.
- *Nomi nella vista Mazzi*: Mazzi è dei mazzi del giocatore; i nomi sono degli avversari.
- *Un collegamento in Impostazioni verso la nuova posizione*: rumore permanente per un caso di una
  volta sola.

**Conseguenze.** +~1,3 KB di JS dell'estensione (singolari in cinque lingue +0,6 KB, schede e gruppi
+0,75 KB): il totale (334,4 KB Chrome) supera di 0,4 KB il budget di 334 KB, alzato a 335 KB
(confermato dal titolare il 2026-12-26). Restano al plurale fisso i conteggi di partite e terre dell'analisi del
mazzo (DeckDeepDive) e il riepilogo dell'import dei backup: da fare a parte.
