# TapLens — bozza testi Chrome Web Store (EN)

> Bozza, allineata alla versione pubblica **0.6.0** e alla landing (`apps/web/src/i18n/en.ts`,
> interruttori in `apps/web/src/lib/availability.ts`). Sostituisce i testi EN di
> `docs/store-listing-0.3.0.md` §1, ormai vecchi (catalogo fisso di 30 archetipi, niente memoria di
> sideboard né pagina Mazzi). Le altre quattro lingue si traducono da qui.
> Niente URL o dati societari (regola *zero hardcoding*): `<SITE_URL>` va sostituito al momento
> dell'incollaggio con il valore di `PUBLIC_SITE_URL`.
>
> Regole: solo funzioni già rilasciate (niente "deck deep dive", account o sync, che non sono in
> 0.6.0); "Endstep" solo come compatibilità; sempre il disclaimer di non affiliazione; nessuna
> metrica, recensione o classifica inventata.

## 1. Titolo (max 75 caratteri, dal manifest)

- **In uso:** `TapLens — Magic match tracker` (29), da `store.name` in
  `apps/extension/src/locales/en.ts`.
- **Proposta:** `TapLens — Magic: The Gathering match tracker` (44). Nomina il gioco per intero,
  come la landing e `llms.txt`. Va cambiato in `store.name` (codice dell'estensione, fuori da questa
  bozza) con un rilascio: non si modifica dalla dashboard.

## 2. Descrizione breve (max 132 caratteri, dal manifest)

- **In uso:** `Automatic Magic: The Gathering match tracking, opponent archetype and draw odds.
  Compatible with endstep.cc.` (108).
- **Proposta (127):**
  `Free Magic: The Gathering match tracker: draw odds, opponent cards and archetype, sideboard memory. Compatible with endstep.cc.`

Anche questa arriva da `store.description` (`locales.test.ts` ne verifica la lunghezza).

## 3. Parole chiave

Il Chrome Web Store **non ha un campo parole chiave**: la ricerca legge titolo, descrizione breve e
descrizione completa, e le norme del programma vietano gli elenchi di parole chiave ("keyword
spam"). Questi termini devono quindi comparire **in frasi naturali** nella descrizione:

`Magic: The Gathering`, `MTG`, `match tracker`, `deck tracker`, `win rate`, `sideboard guide`,
`draw odds`, `opponent archetype`, `metagame`, `endstep.cc`, `Pauper`, `Premodern`, `Modern`,
`Legacy`, `Pioneer`, `Standard`, `Duel Commander`, `PDF decklist`.

## 4. Descrizione completa (testo semplice: il CWS non interpreta il Markdown)

```text
TapLens is a free Magic: The Gathering (MTG) match tracker for your browser, compatible with the endstep.cc web client. It logs your matches on its own, shows draw odds and what your opponent is on in a small in-game overlay, and remembers how you sided in each matchup. No account, no ads, and your data stays on your device.

WHAT IT DOES
• Automatic match detection: matches, games, play or draw and results are logged without pressing a button.
• In-game overlay: exact draw odds for your deck, the opponent's cards with copies and hand reveals, and their likely archetype, matched against the decks of the endstep.cc metagame (in Duel Commander, by commander). It collapses to a single icon when you don't need it.
• Sideboard memory: learnt from how you really side in each matchup (deck, format, opponent's archetype) and shown between games, next to your own sideboard guide and notes.
• Decks: win rate, matchup breakdown and decklist for every deck. Paste a list to import it, with name and format detected; share a deck as an image.
• Win rates that matter: overall, per opposing archetype and on the play vs on the draw. Confirm the archetype in one tap after the match and add a note to any match.
• Tournament-ready PDF: two pages, your decklist and your sideboard guides, made on your device.
• Your data is yours: JSON backup and restore, CSV export of your match history.
• Works in any format played on endstep.cc, including Pauper, Premodern, Modern, Legacy, Pioneer, Standard and Duel Commander.
• Dark, light and warm Tabletop themes; available in English, Italian, German, French and Spanish.

PRIVACY BY DESIGN
• Matches, decks, sideboard guides and notes live in your browser, on your device.
• No account required, no tracking cookies, no ads.
• Anonymous sideboard statistics are off until you turn them on, and contain only cards, archetypes and results: never usernames, never IP addresses. Kept for 12 months; turn them off at any time with the same switch.
• Bug reports are sent only when you choose to, with a diagnostic snapshot scrubbed of personal data that you review first.

TapLens is free: there is no paid plan.

TapLens is an independent project, not affiliated with, sponsored or endorsed by Endstep or Wizards of the Coast. Magic: The Gathering is a trademark of Wizards of the Coast LLC.

Website and FAQ: <SITE_URL>
Privacy policy: <SITE_URL>/privacy
Support: <SITE_URL>/support
```

## 5. Punti elenco brevi (per screenshot, social, AMO "Summary")

1. Logs matches, games, play/draw and results automatically on endstep.cc.
2. In-game overlay: exact draw odds, the opponent's cards and likely archetype; collapses to an icon.
3. Sideboard memory per matchup, shown between games with your guide and notes.
4. Win rates per deck, opposing archetype and play/draw; 2-page PDF for tournaments.
5. Free, no account, data on your device; anonymous stats only if you opt in.

## 6. Controlli prima di incollare

- [ ] Ogni punto corrisponde a una voce `'live'` in `availability.ts` (o a una funzione della 0.6.0
      verificata nel `CHANGELOG.md` dell'estensione).
- [ ] Se esce il "deck deep dive" (mano iniziale e mulligan), aggiungerlo qui e nella landing
      nello stesso rilascio.
- [ ] Quando Firefox è live su AMO (`FIREFOX_ADDON`), nominarlo anche qui.
- [ ] Il paragrafo "Fair play" della bozza 0.3.0 non è stato ripreso: va riverificato sul codice
      attuale prima di riusarlo.
