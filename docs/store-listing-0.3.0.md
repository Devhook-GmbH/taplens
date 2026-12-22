# TapLens 0.3.0 — Materiale per Chrome Web Store e Firefox Add-ons

> Bozza preparata su `main` @ `80d1d57` (ultimo commit del pacchetto `apps/extension` dopo
> `extension-v0.2.0`). release-please produrrà **0.3.0** (`bump-minor-pre-major: true`, quindi i
> `feat!` non portano a 1.0.0).
> Niente URL, e-mail o dati societari in questo file (regola *zero hardcoding*): i segnaposto
> `<SITE_URL>`, `<PRIVACY_EMAIL>` e `<COMPANY>` vanno sostituiti al momento dell'incollaggio con i
> valori di GitHub Variables / `docs/setup-secrets.md`.

## 0. Da sistemare prima dell'invio

| #  | Problema | Dove | Azione |
| -- | -------- | ---- | ------ |
| B1 | ✅ **Risolto: le draw odds escono in 0.3.0** (ADR-0016), quindi la descrizione breve attuale, che le cita, resta. Titolo e descrizione breve del Chrome Web Store **non si modificano nella dashboard**: arrivano dal manifest (`__MSG_extName__` / `__MSG_extDescription__`, generati da `store.name` / `store.description` in `apps/extension/src/locales/*.ts`). | `apps/extension/src/locales/{it,en,de,fr,es}.ts` | Nessuna. Lunghezze verificate ≤ 132 (vedi §1.2). Se le draw odds venissero tolte da 0.3.0, usare i testi di riserva della §1.2 **prima del tag** `extension-v0.3.0`. |
| B2 | ✅ **Risolto: icone rigenerate dal marchio** (`apps/web/public/favicon.svg`: quadrato `#07090c`, anello e punto `#5ff0ae`). La 128×128 ha il disegno in 96×96 con 16 px trasparenti per lato (bbox verificata `96x96+16+16`); 16/32/48 restano a pieno formato per la barra degli strumenti. Aggiunte 64 e 96 per AMO, dichiarate nel manifest. | `apps/extension/public/icon/*.png`, `apps/extension/wxt.config.ts` | Nessuna. |
| B3 | ✅ **Risolto: Firefox è nella pipeline di release.** Il job `build` produce anche `taplens-<versione>-firefox.zip` e l'archivio sorgenti `taplens-<versione>-sources.zip`, li passa al linter Mozilla (`web-ext lint`) e li allega alla GitHub Release con i checksum. L'archivio sorgenti è una lista chiusa (`apps/extension/source-archive.ts`) controllata a ogni zip: radice del monorepo, `apps/extension`, `packages/shared`, `packages/ui`, lockfile e README di build. Contiene anche i valori pubblici di quella build (`amo-build.env`). Verificato: dall'archivio estratto in una cartella vuota, seguendo `BUILD-FROM-SOURCE.md`, si ottiene un pacchetto identico byte per byte. Il job `publish-firefox` (AMO API v5) resta spento finché `ENABLE_AMO_SUBMIT` non vale `true`. | `.github/workflows/release.yml`, `apps/extension/wxt.config.ts` | Prima uscita su AMO a mano, con i due zip allegati alla release (§2.5). Poi creare le chiavi API AMO (`AMO_JWT_ISSUER`/`AMO_JWT_SECRET` nell'environment `firefox-add-ons`) e impostare `ENABLE_AMO_SUBMIT=true`. |
| B4 | ✅ **Risolto: l'add-on ID è obbligatorio.** `WXT_FIREFOX_ADDON_ID` è impostata nelle GitHub Variables. Il gate fail-fast di `release.yml` la richiede e la build rifiuta uno zip Firefox senza ID (hook `zip:start` in `wxt.config.ts`), quindi un pacchetto senza `gecko.id` non può uscire. | GitHub `vars.*`, `apps/extension/wxt.config.ts` | Nessuna. L'ID non va più cambiato dopo la prima pubblicazione su AMO. |
| B5 | ✅ **Azionato il 2026-12-17: 0.3.0 è pubblicata (pubblica) sul Chrome Web Store, `EXTENSION_0_3_0` = `'live'`.** Contesto originale: La landing segna ancora "In arrivo" le funzioni che 0.3.0 rilascia (rilevamento, overlay con draw odds, conferma archetipo, storico, winrate, PDF). Allineamento verificato: rilevamento e winrate (con conferma archetipo) passano da `EXTENSION_0_3_0`; i testi che descrivono funzioni uscite dopo 0.3.0 (overlay con copie, rivelazioni e tema Tabletop caldo, memoria di sideboard, pagina Mazzi, PDF in due pagine) passano da `EXTENSION_NEXT`, da portare a `'live'` all'approvazione della release successiva; account e sync restano "In arrivo". | `apps/web/src/lib/availability.ts` | Portare `EXTENSION_0_3_0` da `'soon'` a `'live'` nel commit che segue l'approvazione di 0.3.0 sul Chrome Web Store, così landing e store dicono la stessa cosa. |
| B6 | ✅ **Risolto con un interruttore: `FIREFOX_ADDON`.** Finché vale `'soon'` la landing nomina Firefox solo come "in arrivo" (fascia "trust" dell'hero e FAQ; la descrizione meta resta Chrome, Edge e Brave), e la FAQ dice che Safari non è ancora supportato. Con `'live'` Firefox compare insieme in descrizione meta, fascia "trust" dell'hero, FAQ sui browser e dati strutturati (`operatingSystem`), in tutte e cinque le lingue. I testi sono in `firefox.*` dei dizionari e sono coperti da `availability.test.ts`. | `apps/web/src/lib/availability.ts`, `apps/web/src/i18n/*.ts` | Portare `FIREFOX_ADDON` a `'live'` nel commit che segue l'approvazione su AMO. |
| B7 | (minore) Lo snapshot diagnostico ha `browser: chrome/edge/brave/opera/other`, senza `firefox`. | `packages/shared/src/schemas/diagnostics.ts` | Non blocca la review. Da aggiungere con una migrazione di schema dedicata. |

## 1. Testi dello store

Le "Novità" (§1.4) vanno usate come *Release notes* della versione su AMO. Il Chrome Web Store non
ha un campo dedicato: lì restano nella descrizione completa, nel blocco finale "Novità".

### 1.1 Titolo (dal manifest, max 75 caratteri su CWS)

Invariati rispetto a `store.name`, già sotto i limiti:

| Lingua | Titolo |
| ------ | ------ |
| IT | TapLens — Tracker partite di Magic |
| EN | TapLens — Magic match tracker |
| DE | TapLens — Magic-Match-Tracker |
| FR | TapLens — Tracker de parties Magic |
| ES | TapLens — Tracker de partidas de Magic |

### 1.2 Descrizione breve (dal manifest, max 132 caratteri)

In uso: `store.description` in `apps/extension/src/locales/*.ts` (cita le draw odds, che escono in 0.3.0), verificata ≤ 132 caratteri da `locales.test.ts`. Qui sotto, i **testi di riserva senza draw odds**, da usare solo se la funzione venisse tolta dalla release (lunghezza tra parentesi):

| Lingua | Testo | Car. |
| ------ | ----- | ---- |
| IT | Traccia da solo le partite di Magic: The Gathering: archetipo avversario, winrate, guide di sideboard. Compatibile con endstep.cc. | 130 |
| EN | Automatic Magic: The Gathering match tracking: opponent archetype, win rates, sideboard guides. Compatible with endstep.cc. | 123 |
| DE | Trackt deine Magic: The Gathering-Matches automatisch: gegnerischer Archetyp, Winrates, Sideboard-Guides. Kompatibel mit endstep.cc. | 132 |
| FR | Suivi automatique de vos parties de Magic: The Gathering : archétype adverse, winrate, guides de sideboard. Compatible endstep.cc. | 130 |
| ES | Registro automático de partidas de Magic: The Gathering: arquetipo rival, winrate y guías de sideboard. Compatible con endstep.cc. | 130 |

**Riassunto AMO (max 250 caratteri):** si usa la descrizione breve seguita da questa frase:

- IT: `Gratis, senza account: i tuoi dati restano sul tuo dispositivo.`
- EN: `Free, no account needed: your data stays on your device.`
- DE: `Kostenlos, ohne Konto: deine Daten bleiben auf deinem Gerät.`
- FR: `Gratuit, sans compte : vos données restent sur votre appareil.`
- ES: `Gratis y sin cuenta: tus datos se quedan en tu dispositivo.`

(La somma più lunga, IT, arriva a 194 caratteri.)

### 1.3 Descrizione completa

Va incollata come testo semplice: il Chrome Web Store non interpreta il Markdown, mentre i "•" e le
righe vuote vengono mantenuti.
Le draw odds escono in 0.3.0 (ADR-0016): le righe relative sono incluse in tutte le lingue.

#### IT

```text
TapLens tiene gli appunti mentre tu giochi a Magic: The Gathering. Compatibile con endstep.cc: traccia le tue partite in automatico, ti mostra cosa ha giocato l'avversario e ti aiuta a preparare il sideboard. 100% gratuito, senza account, senza pubblicità.

COSA FA
• Rilevamento automatico: partite, game, di mano o di pesca ed esito vengono registrati senza premere nulla.
• Overlay in partita: carte avversarie viste, archetipo stimato e la tua guida di sideboard dal game 2. Si riduce a una singola icona quando non ti serve.
• Conferma dell'archetipo con un tocco: a fine match scegli tra le tre stime più probabili (o salti). Catalogo di 30 archetipi tra Pauper, Modern, Premodern, Legacy e Pioneer.
• Mazzi: importa la lista da endstep.cc, Arena o MTGO e collega il mazzo attivo a ogni partita.
• Dashboard: storico con filtri, winrate per mazzo, formato e archetipo avversario, di mano contro di pesca.
• Guide di sideboard per ogni matchup, con controlli sulla lista ed export PDF (lista + guide) pronto da stampare per il torneo.
• I tuoi dati sono tuoi: backup JSON, ripristino ed export CSV dello storico.
• Probabilità di pescata esatte nel game 1, calcolate sulla tua lista e sulle carte che hai già visto.
• In 5 lingue: italiano, inglese, tedesco, francese e spagnolo.

PRIVACY PRIMA DI TUTTO
• Storico, mazzi e statistiche restano nel tuo browser, sul tuo dispositivo.
• Nessun account obbligatorio, nessun cookie, nessun tracciamento pubblicitario.
• Statistiche anonime sulle sidate solo se le attivi tu (spente per impostazione predefinita): solo carte, archetipi ed esiti, mai nomi utente o indirizzi IP. Conservate 12 mesi, revocabili con lo stesso interruttore.

GIOCO LEALE
TapLens legge solo ciò che è già sul tuo schermo: le informazioni pubbliche della partita e le tue carte. Le probabilità di pescata vengono dalla tua lista e dalle carte che hai già visto: TapLens non conosce mai l'ordine del tuo grimorio, non accede mai alla mano o al grimorio dell'avversario e non interviene sulla partita.

TapLens è un progetto indipendente, non affiliato, sponsorizzato o approvato da Endstep o Wizards of the Coast. Magic: The Gathering è un marchio di Wizards of the Coast LLC.

Privacy policy: <SITE_URL>/it/privacy
```

#### EN

```text
TapLens keeps the notes while you play Magic: The Gathering. Compatible with endstep.cc: it tracks your matches automatically, shows what your opponent played and helps you plan your sideboard. 100% free, no account, no ads.

WHAT IT DOES
• Automatic tracking: matches, games, play or draw and results are logged without pressing a button.
• In-game overlay: opponent cards seen, estimated archetype and your sideboard guide from game 2. Collapses to a single icon when you don't need it.
• One-tap archetype check: after the match, pick from the three most likely archetypes (or skip). A catalogue of 30 archetypes across Pauper, Modern, Premodern, Legacy and Pioneer.
• Decks: import your list from endstep.cc, Arena or MTGO and link the active deck to every match.
• Dashboard: filterable history, win rates per deck, format and opposing archetype, on the play vs on the draw.
• Sideboard guides for every matchup, with list checks, and a print-ready PDF export (decklist + guides) for tournaments.
• Your data is yours: JSON backup and restore, CSV export of your history.
• Exact draw odds in game 1, computed from your own list and the cards you have already seen.
• Available in 5 languages: English, Italian, German, French and Spanish.

PRIVACY FIRST
• History, decks and stats stay in your browser, on your device.
• No mandatory account, no cookies, no ad tracking.
• Anonymous sideboard statistics only if you turn them on (off by default): cards, archetypes and results only, never usernames or IP addresses. Kept for 12 months; switch them off at any time with the same toggle.

FAIR PLAY
TapLens reads only what is already on your screen: the public game information and your own cards. Draw odds come from your list and the cards you have already seen: TapLens never knows the order of your library, never accesses the opponent's hand or library and never interferes with the game.

TapLens is an independent project, not affiliated with, sponsored or endorsed by Endstep or Wizards of the Coast. Magic: The Gathering is a trademark of Wizards of the Coast LLC.

Privacy policy: <SITE_URL>/privacy
```

#### DE

```text
TapLens führt Buch, während du Magic: The Gathering spielst. Kompatibel mit endstep.cc: trackt deine Matches automatisch, zeigt, was dein Gegner gespielt hat, und hilft dir beim Sideboarding. 100 % kostenlos, ohne Konto, ohne Werbung.

FUNKTIONEN
• Automatisches Tracking: Matches, Games, Anfang oder Ziehen und Ergebnis werden ohne Knopfdruck erfasst.
• In-Game-Overlay: gesehene Karten des Gegners, geschätzter Archetyp und ab Game 2 dein Sideboard-Guide. Lässt sich auf ein einziges Symbol einklappen.
• Archetyp mit einem Tipp bestätigen: Wähle nach dem Match aus den drei wahrscheinlichsten Archetypen (oder überspringe). Katalog mit 30 Archetypen aus Pauper, Modern, Premodern, Legacy und Pioneer.
• Decks: Importiere deine Liste aus endstep.cc, Arena oder MTGO und verknüpfe das aktive Deck mit jedem Match.
• Dashboard: filterbarer Verlauf, Winrates pro Deck, Format und gegnerischem Archetyp, Anfang vs. Ziehen.
• Sideboard-Guides für jedes Matchup mit Listenprüfung und druckfertigem PDF-Export (Deckliste + Guides) fürs Turnier.
• Deine Daten gehören dir: JSON-Backup und Wiederherstellung, CSV-Export des Verlaufs.
• Exakte Ziehwahrscheinlichkeiten in Spiel 1, berechnet aus deiner Liste und den bereits gesehenen Karten.
• In 5 Sprachen: Deutsch, Englisch, Italienisch, Französisch und Spanisch.

PRIVATSPHÄRE ZUERST
• Verlauf, Decks und Statistiken bleiben in deinem Browser, auf deinem Gerät.
• Kein Pflichtkonto, keine Cookies, kein Werbetracking.
• Anonyme Sideboard-Statistiken nur, wenn du sie einschaltest (standardmäßig aus): nur Karten, Archetypen und Ergebnisse, niemals Benutzernamen oder IP-Adressen. 12 Monate gespeichert, jederzeit mit demselben Schalter widerrufbar.

FAIRPLAY
TapLens liest nur, was ohnehin auf deinem Bildschirm steht: die öffentlichen Spielinformationen und deine eigenen Karten. Die Ziehwahrscheinlichkeiten stammen aus deiner Liste und den bereits gesehenen Karten: TapLens kennt nie die Reihenfolge deiner Bibliothek, greift nie auf Hand oder Bibliothek des Gegners zu und greift nicht in das Spiel ein.

TapLens ist ein unabhängiges Projekt und steht in keiner Verbindung zu Endstep oder Wizards of the Coast, wird von ihnen weder gesponsert noch unterstützt. Magic: The Gathering ist eine Marke von Wizards of the Coast LLC.

Datenschutzerklärung: <SITE_URL>/de/privacy
```

#### FR

```text
TapLens prend des notes pendant que vous jouez à Magic: The Gathering. Compatible avec endstep.cc : suit vos parties automatiquement, montre ce que votre adversaire a joué et vous aide à préparer votre sideboard. 100 % gratuit, sans compte, sans publicité.

FONCTIONNALITÉS
• Suivi automatique : parties, manches, à la main ou à la pioche et résultats enregistrés sans appuyer sur un bouton.
• Overlay en jeu : cartes adverses vues, archétype estimé et votre guide de sideboard dès la manche 2. Se réduit à une seule icône quand vous n'en avez pas besoin.
• Confirmation de l'archétype en un geste : en fin de match, choisissez parmi les trois archétypes les plus probables (ou passez). Catalogue de 30 archétypes en Pauper, Modern, Premodern, Legacy et Pioneer.
• Decks : importez votre liste depuis endstep.cc, Arena ou MTGO et associez le deck actif à chaque partie.
• Tableau de bord : historique filtrable, winrate par deck, format et archétype adverse, à la main contre à la pioche.
• Guides de sideboard pour chaque matchup, avec vérification de la liste, et export PDF prêt à imprimer (decklist + guides) pour les tournois.
• Vos données vous appartiennent : sauvegarde et restauration JSON, export CSV de l'historique.
• Probabilités de pioche exactes en partie 1, calculées sur votre liste et les cartes déjà vues.
• Disponible en 5 langues : français, anglais, italien, allemand et espagnol.

LA CONFIDENTIALITÉ D'ABORD
• Historique, decks et statistiques restent dans votre navigateur, sur votre appareil.
• Aucun compte obligatoire, aucun cookie, aucun pistage publicitaire.
• Statistiques anonymes de sideboard uniquement si vous les activez (désactivées par défaut) : cartes, archétypes et résultats seulement, jamais de pseudonymes ni d'adresses IP. Conservées 12 mois, révocables à tout moment avec le même interrupteur.

FAIR-PLAY
TapLens lit uniquement ce qui est déjà à votre écran : les informations publiques de la partie et vos propres cartes. Les probabilités de pioche viennent de votre liste et des cartes déjà vues : TapLens ne connaît jamais l'ordre de votre bibliothèque, n'accède jamais à la main ni à la bibliothèque de l'adversaire et n'intervient pas dans la partie.

TapLens est un projet indépendant, non affilié à Endstep ou Wizards of the Coast, ni sponsorisé ou approuvé par eux. Magic: The Gathering est une marque de Wizards of the Coast LLC.

Politique de confidentialité : <SITE_URL>/fr/privacy
```

#### ES

```text
TapLens toma notas mientras juegas a Magic: The Gathering. Compatible con endstep.cc: registra tus partidas automáticamente, te muestra lo que ha jugado tu rival y te ayuda a preparar el sideboard. 100 % gratis, sin cuenta, sin anuncios.

QUÉ HACE
• Registro automático: partidas, juegos, si empiezas o robas y el resultado, sin pulsar ningún botón.
• Overlay en partida: cartas rivales vistas, arquetipo estimado y tu guía de sideboard desde el juego 2. Se reduce a un solo icono cuando no lo necesitas.
• Confirma el arquetipo con un toque: al final de la partida eliges entre los tres arquetipos más probables (o lo saltas). Catálogo de 30 arquetipos de Pauper, Modern, Premodern, Legacy y Pioneer.
• Mazos: importa tu lista desde endstep.cc, Arena o MTGO y vincula el mazo activo a cada partida.
• Panel: historial con filtros, winrate por mazo, formato y arquetipo rival, empezando frente a robando.
• Guías de sideboard para cada emparejamiento, con comprobación de la lista, y exportación a PDF lista para imprimir (lista + guías) para torneos.
• Tus datos son tuyos: copia de seguridad y restauración en JSON, exportación del historial a CSV.
• Probabilidades de robo exactas en el game 1, calculadas con tu lista y las cartas que ya has visto.
• Disponible en 5 idiomas: español, inglés, italiano, alemán y francés.

PRIVACIDAD ANTE TODO
• Historial, mazos y estadísticas se quedan en tu navegador, en tu dispositivo.
• Sin cuenta obligatoria, sin cookies, sin rastreo publicitario.
• Estadísticas anónimas de sideboard solo si las activas (desactivadas por defecto): solo cartas, arquetipos y resultados, nunca nombres de usuario ni direcciones IP. Se conservan 12 meses y puedes revocarlas en cualquier momento con el mismo interruptor.

JUEGO LIMPIO
TapLens solo lee lo que ya está en tu pantalla: la información pública de la partida y tus propias cartas. Las probabilidades de robo salen de tu lista y de las cartas que ya has visto: TapLens nunca conoce el orden de tu biblioteca, nunca accede a la mano ni a la biblioteca del rival y no interviene en la partida.

TapLens es un proyecto independiente, no afiliado, patrocinado ni respaldado por Endstep ni por Wizards of the Coast. Magic: The Gathering es una marca comercial de Wizards of the Coast LLC.

Política de privacidad: <SITE_URL>/es/privacy
```

### 1.4 Novità / Release notes

Elenca la 0.3.0 e richiama la 0.2.0, che ha introdotto le 5 lingue e Firefox. Per AMO va incollata
nelle *Release notes* della versione. Su CWS va in fondo alla descrizione completa, con il titolo
"NOVITÀ" / "WHAT'S NEW" / "NEUIGKEITEN" / "NOUVEAUTÉS" / "NOVEDADES".

#### IT

```text
0.3.0
• Le partite su endstep.cc vengono tracciate in automatico e salvate sul tuo dispositivo: game, di mano o di pesca, esito e carte avversarie viste.
• Import dei mazzi (endstep.cc, Arena, MTGO) e mazzo attivo collegato a ogni partita.
• Nuova dashboard: storico con filtri, grafici del winrate, backup JSON ed export CSV.
• Guide di sideboard per matchup, mostrate nell'overlay dal game 2, ed export PDF di lista e guide.
• Conferma dell'archetipo avversario a fine match, con un catalogo di 30 archetipi.
• Le statistiche anonime ora sono spente finché non le attivi tu.
• TapLens è interamente gratuito: nessun piano a pagamento.
• Overlay più leggero in partita.
• Probabilità di pescata esatte nel game 1, dal tuo mazzo attivo.

0.2.0
• Disponibile in 5 lingue (IT, EN, DE, FR, ES), con cambio lingua immediato.
• Nuova versione per Firefox.
```

#### EN

```text
0.3.0
• Matches on endstep.cc are now tracked automatically and saved on your device: games, play or draw, result and opponent cards seen.
• Deck import (endstep.cc, Arena, MTGO) with the active deck linked to every match.
• New dashboard: filterable history, win-rate charts, JSON backup and CSV export.
• Sideboard guides per matchup, shown in the overlay from game 2, plus PDF export of decklist and guides.
• Confirm the opponent's archetype after the match, with a catalogue of 30 archetypes.
• Anonymous statistics are now off until you turn them on.
• TapLens is entirely free: no paid plan.
• A lighter in-game overlay.
• Exact draw odds in game 1, from your active deck.

0.2.0
• Available in 5 languages (EN, IT, DE, FR, ES), switchable instantly.
• New Firefox version.
```

#### DE

```text
0.3.0
• Matches auf endstep.cc werden jetzt automatisch getrackt und auf deinem Gerät gespeichert: Games, Anfang oder Ziehen, Ergebnis und gesehene Karten des Gegners.
• Deck-Import (endstep.cc, Arena, MTGO), aktives Deck mit jedem Match verknüpft.
• Neues Dashboard: filterbarer Verlauf, Winrate-Diagramme, JSON-Backup und CSV-Export.
• Sideboard-Guides pro Matchup, im Overlay ab Game 2, dazu PDF-Export von Deckliste und Guides.
• Gegnerischen Archetyp nach dem Match bestätigen, mit einem Katalog von 30 Archetypen.
• Anonyme Statistiken sind jetzt aus, bis du sie einschaltest.
• TapLens ist komplett kostenlos: kein Bezahlplan.
• Schlankeres In-Game-Overlay.
• Exakte Ziehwahrscheinlichkeiten in Spiel 1, aus deinem aktiven Deck.

0.2.0
• In 5 Sprachen verfügbar (DE, EN, IT, FR, ES), sofort umschaltbar.
• Neue Version für Firefox.
```

#### FR

```text
0.3.0
• Les parties sur endstep.cc sont désormais suivies automatiquement et enregistrées sur votre appareil : manches, main ou pioche, résultat et cartes adverses vues.
• Import de decks (endstep.cc, Arena, MTGO), deck actif associé à chaque partie.
• Nouveau tableau de bord : historique filtrable, graphiques de winrate, sauvegarde JSON et export CSV.
• Guides de sideboard par matchup, affichés dans l'overlay dès la manche 2, et export PDF de la decklist et des guides.
• Confirmation de l'archétype adverse en fin de match, avec un catalogue de 30 archétypes.
• Les statistiques anonymes sont désormais désactivées tant que vous ne les activez pas.
• TapLens est entièrement gratuit : aucune offre payante.
• Overlay en jeu plus léger.
• Probabilités de pioche exactes en partie 1, à partir de votre deck actif.

0.2.0
• Disponible en 5 langues (FR, EN, IT, DE, ES), changement de langue instantané.
• Nouvelle version pour Firefox.
```

#### ES

```text
0.3.0
• Las partidas en endstep.cc ahora se registran automáticamente y se guardan en tu dispositivo: juegos, si empiezas o robas, resultado y cartas rivales vistas.
• Importación de mazos (endstep.cc, Arena, MTGO), con el mazo activo vinculado a cada partida.
• Nuevo panel: historial con filtros, gráficos de winrate, copia de seguridad JSON y exportación CSV.
• Guías de sideboard por emparejamiento, en el overlay desde el juego 2, y exportación a PDF de la lista y las guías.
• Confirma el arquetipo rival al final de la partida, con un catálogo de 30 arquetipos.
• Las estadísticas anónimas ahora están desactivadas hasta que las actives.
• TapLens es totalmente gratis: sin planes de pago.
• Overlay en partida más ligero.
• Probabilidades de robo exactas en el game 1, a partir de tu mazo activo.

0.2.0
• Disponible en 5 idiomas (ES, EN, IT, DE, FR), con cambio instantáneo.
• Nueva versión para Firefox.
```

## 2. Review: permessi e privacy

I campi della scheda *Privacy practices* del Chrome Web Store vanno compilati in inglese. Le
risposte qui sotto sono pronte da incollare.

### 2.1 Single purpose

```text
TapLens is a match tracker for Magic: The Gathering games played on the endstep.cc web client. It records the user's own matches (games, play/draw, result, opponent cards that are publicly visible), stores them locally, and shows the user's statistics, decks, sideboard guides and exact draw odds computed from the user's own decklist in a collapsible in-game overlay, the popup and a local dashboard page.
```

### 2.2 Giustificazione dei permessi

Il manifest chiede **un solo host**, `https://endstep.cc/*`: i content script e, dallo stesso host,
`host_permissions` per leggere dal background il metagame pubblico del client (ADR-0026, nessun nuovo
avviso all'installazione). Permessi API: `storage` e, solo su Chromium da ADR-0060, `scripting` (nessun
avviso proprio). Non ci sono `tabs`, `webRequest`, `cookies` né `<all_urls>`.

**`scripting`** (Chrome Web Store, campo di giustificazione; da incollare al primo invio che lo include)

```text
Used only after TapLens is installed or updated, to put its own content script back into endstep.cc tabs that are already open, so the in-game overlay and match tracking keep working without the user reloading the page. It injects only the extension's own packaged files, only into endstep.cc pages (the single host permission), never code from elsewhere, and reads nothing from the page.
```

**`storage`**

```text
Used to save the user's preferences locally (interface language, overlay collapsed/expanded state and position, dashboard colour theme, active deck, and the anonymous-statistics opt-in switch, which is off by default). Match history, decks and sideboard guides are stored in the extension's own IndexedDB on the user's device. No data in storage is synced to or read by any server.
```

**Accesso all'host `https://endstep.cc/*` (content script)**

```text
TapLens only works on endstep.cc, the web client where the user plays Magic: The Gathering, and requests access to that single origin and nothing else.

Two content scripts run there:
1. An isolated-world script that renders the collapsible in-game overlay (inside a Shadow DOM) and observes only the game screen's container to know when a game is mounted and which seat is the user's.
2. A small script in the page's main world, injected at document_start, that observes the game's WebSocket stream in read-only mode. It wraps the WebSocket constructor with a Proxy so every socket is created exactly as the page requested; it never sends, delays, modifies or reorders any frame. It attaches a listener only to the game-stream socket (path /play/<engine>/ws) and only to incoming messages; authentication, lobby and profile sockets are never listened to. Each frame passes through a strict allow-list that keeps only public game facts (game start, turn, cards played to public zones such as battlefield, stack, graveyard and exile, game result) and, for draw odds, the user's own cards outside the library (names and per-game card numbers the server already sends to that user alone) plus the size of the user's library. A hand is kept only when the server sent it with every card named, which is only ever the user's own; the opponent's hidden cards are never projected, and the contents and order of any library are never read. Credentials, tickets and raw messages never leave this script. The public facts are posted to the extension's isolated script on the same page origin, where they are re-validated against strict schemas. If the protocol version changes, the listener removes itself and tracking stops.

The same main-world script reads, in read-only mode, the responses the page itself receives for the user's own match details, saved-deck list and folders (allow-listed fields only: format, deck names, card names and counts). For the user's own saved decks that are new or changed since the last visit, it requests the full list itself: GET, same origin, one at a time, at most 60 per visit, with the browser's own cookies only; it never reads, copies or adds any header or token, and it stops at the first refusal or rate limit. The extension's background also reads endstep.cc's public, unauthenticated metagame statistics (archetypes and their most played cards) without cookies, at most once an hour and only for formats that changed, to recognise opponent archetypes; this is why the single host is also declared in host_permissions.

The server already hides the opponent's hidden information (hand, library), and TapLens never reads or reports it. Draw odds are computed locally from the user's own decklist minus the cards the user can already see; they reveal nothing the user could not count by hand, and they stop as soon as the library order is no longer random. This complies with endstep.cc's rules against tools that reveal hidden information or give an unfair advantage. TapLens does not automate any game action.
```

### 2.3 Remote code

Risposta: **"No, I am not using remote code."**

```text
All JavaScript is bundled in the package. The extension does not use eval, new Function, remote scripts or remotely hosted WebAssembly. The only network requests are optional JSON POSTs: anonymous statistics, sent only after the user opts in, and a bug report the user reviews and explicitly sends.
```

### 2.4 Data usage (Chrome Web Store)

Google considera "raccolta" solo i dati che lasciano il dispositivo. Lo storico locale non va
quindi dichiarato. Escono dal dispositivo solo due tipi di dati:

| Flusso | Quando | Contenuto (schema) | Categoria CWS da spuntare |
| ------ | ------ | ------------------ | ------------------------- |
| Telemetria sideboard (`telemetry-ingest`) | Solo con opt-in esplicito, che è spento di default. Il consenso viene verificato prima di ogni richiesta e, in caso di dubbio, l'invio non parte. | `SideboardTelemetryEventSchema` (strict): settimana ISO, formato, archetipi, numero del game, mano/pesca, carte dentro/fuori, esito | **Website content** (contenuto di gioco letto da endstep.cc) |
| Segnalazione bug (`bug-report-ingest`) | Solo su invio esplicito dell'utente, dopo aver visto lo snapshot | `DiagnosticSnapshotSchema` (strict): versione, browser, contatori, eventi diagnostici. Più un testo libero facoltativo, ripulito con `redactText` | Nessuna categoria personale. Si può valutare **Website content** per prudenza (il testo libero) |

Mai inviati: PII, dati di autenticazione, cronologia web, posizione, comunicazioni personali,
attività utente (click, tasti), dati finanziari o sanitari.

Certificazioni (vanno spuntate tutte e tre):

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** `<SITE_URL>/privacy`

### 2.5 Note per i revisori

**Chrome Web Store** (campo *Notes to reviewers* / test instructions):

```text
TapLens is free: no paid plan, no paywall, no ads, no in-app purchases, no affiliate links. No account or login is required.

To test: open https://endstep.cc, start a practice match against the bot (guest session, no account needed). The overlay appears in-game and collapses to a single icon; after the match it asks to confirm the opponent's archetype. Open the popup (toolbar icon), then "Open dashboard" to see history, win rates, decks and sideboard guides.

Privacy: data is stored locally (IndexedDB + extension storage). Anonymous statistics are off by default and are only sent after the user turns on the switch in the popup. The payload contains no user ID, username, IP, device or session identifier, and is validated against a strict schema before sending. GDPR: legal basis is consent (Art. 6(1)(a)), retention 12 months, data processed in the EU. Privacy policy: <SITE_URL>/privacy
```

**Firefox Add-ons**:

- Dichiarazione dati: già nel manifest, `data_collection_permissions: { required: ['none'],
  optional: ['technicalAndInteraction'] }`. Su Firefox la telemetria parte solo se l'utente
  concede il permesso del browser **e** attiva l'opt-in.
- **Pacchetto sorgenti obbligatorio**: è `taplens-<versione>-sources.zip`, allegato alla GitHub Release
  insieme a `taplens-<versione>-firefox.zip`. È verificato a ogni zip (`apps/extension/source-archive.ts`)
  e contiene `BUILD-FROM-SOURCE.md` (istruzioni in inglese per i revisori) e `amo-build.env` (valori
  pubblici della build). La ricostruzione da archivio pulito è stata verificata identica byte per byte.
- *Notes to reviewer* (in inglese):

```text
Build from source: see BUILD-FROM-SOURCE.md at apps/extension/ in the source archive.
- Node.js 22 (>= 22.12.0), pnpm 10.34.7 (corepack enable)
- pnpm install --frozen-lockfile --ignore-scripts
- set -a; . apps/extension/amo-build.env; set +a   (public build values of this release, compiled into the bundle by design; none is a secret)
- pnpm --filter @taplens/extension build:firefox
- Output: apps/extension/.output/firefox-mv3/ (identical to the submitted package)

The main-world content script (endstep-tap) observes the endstep.cc game WebSocket in read-only mode via a Proxy on the constructor; see the justification above (same text as section 2.2). No remote code; the only network calls are the opt-in anonymous statistics and user-initiated bug reports.
```

## 3. Checklist degli asset grafici

Aggiornata il 2026-12-14. Gli screenshot e la tile sono in `apps/extension/store-assets/png/<lingua>/`
(en, it, de, es, fr). Si rigenerano con:

```sh
pnpm --filter @taplens/extension build:chrome
pnpm --filter @taplens/extension store:assets        # STORE_LOCALES=en per una sola lingua
```

Il generatore (`apps/extension/store-assets/`, Playwright) carica l'estensione **reale** compilata e
non fa parte del bundle. Storico e mazzi passano da `backup:import`, la guida da `guide:save`, la
partita dal tap reale su un socket di gioco sintetico. I dati sono anonimi e deterministici: nessun
utente, nessuna partita registrata, nessuna immagine di carte. Il tavolo è astratto, non riproduce
il client di endstep.cc. Il risultato è identico byte per byte a ogni esecuzione. Ogni PNG è
controllato in scrittura: dimensione esatta, RGB a 8 bit senza canale alfa (24 bit). Se una
didascalia esce dal suo riquadro in una qualsiasi lingua, la generazione fallisce.

| Asset | Store | Requisito | Stato | Note |
| ----- | ----- | --------- | ----- | ---- |
| Icona 128×128 PNG | CWS (obbligatoria) | 96×96 di disegno più 16 px trasparenti per lato | ✅ Conforme | Verificata il 2026-12-14: bbox dell'alfa `96x96+16+16`, angoli trasparenti, anello leggibile su sfondo chiaro e scuro. |
| Icone 16/32/48 PNG | Manifest | — | ✅ Rigenerate | Stesso disegno della 128, a pieno formato. |
| Icone 64 e 96 PNG | AMO | 32×32 e 64×64 per la scheda | ✅ Presenti | Dichiarate in `icons` nel manifest (Chrome e Firefox). La 64×64 è a pieno formato con angoli arrotondati trasparenti, leggibile su chiaro e scuro. |
| Screenshot 1280×800 | CWS (almeno 1, massimo 5) | 1280×800 o 640×400, angoli squadrati, nessun bordo | ✅ Pronti | 5 per lingua, in 5 lingue: `01-live-overlay`, `02-draw-odds`, `03-archetype`, `04-sideboard-guide`, `05-dashboard`. |
| Screenshot 1280×800 | AMO | Consigliato 1280×800 (rapporto 1,6:1) | ✅ Pronti | Si riusa lo stesso set. |
| Small promo tile 440×280 | CWS (facoltativa) | PNG/JPEG | ✅ Pronta | `promo-tile-440x280.png` per lingua: marchio, claim e l'overlay reale. |
| Marquee 1400×560 | CWS (facoltativa) | Necessaria per essere messi in evidenza | ❌ Manca | Bassa priorità. |
| Video YouTube | CWS (facoltativo) | — | ❌ | Bassa priorità. |
| `og.png` 1200×630 | Landing | — | ✅ | Non vale come asset dello store (misura diversa), ma è una buona base grafica per la tile. |

**Screenshot** (ordine di caricamento consigliato):

1. `01-live-overlay`: overlay a due colonne in partita. A sinistra il mazzo attivo con le probabilità esatte del game 1, a destra le carte avversarie viste e l'archetipo stimato (Dimir Terror).
2. `02-draw-odds`: lo stesso overlay trascinato nell'angolo in alto a sinistra del tavolo (si sposta dove serve, anche con le frecce).
3. `03-archetype`: conferma dell'archetipo a fine match (tre stime + "Salta").
4. `04-sideboard-guide`: tra game 1 e game 2, il riquadro del piano di sideboard contro l'archetipo stimato, con note.
5. `05-dashboard`: dashboard a due pannelli (sidebar e contenuto), metà in tema scuro e metà in tema chiaro: 44 match, filtri, winrate per mazzo, formato e archetipo avversario.

Il badge di versione nella sidebar della dashboard mostra la versione della build da cui sono generati gli screenshot: rigenerarli dopo il bump di release-please, così il badge dice `v0.3.0`.

Le didascalie non usano il marchio "Endstep". Le note della guida sono nella lingua dello screenshot.
