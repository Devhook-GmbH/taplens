# ADR-0034 — Copie delle carte avversarie viste: istanze distinte per game, massimo sul match

**Stato:** accettata · 2026-12-16 (implementata: `packages/shared/src/endstep/{protocol,bridge,tracker}.ts`,
`apps/extension/src/lib/overlay/view-model.ts`)

**Contesto.** In «Carte avversarie viste» ogni carta mostrava `1x`, anche quando l'avversario giocava
due copie distinte della stessa carta (es. due Satyr Wayfinder). Il tracker teneva un solo nome per
carta e la proiezione del protocollo scartava l'id d'istanza che gli eventi del client già portano
(`cardId` su lancio, terra giocata, cambio di zona; `cardIds[]` allineati a `cardNames[]` nelle
rivelazioni; `id` degli oggetti negli stati completi). L'id è per game e stabile tra le zone (come per
le carte proprie, ADR-0016).

**Decisione.**
1. **In un game:** copie di una carta = id d'istanza distinti visti (giocate, rivelate o negli stati
   completi). La stessa carta che cambia zona (cimitero, rianimata, rimbalzata, rilanciata) resta una.
   Un evento senza id conta come una copia vista, mai di più: in mancanza di id non si sovrastima.
2. **Nel match (Bo3):** il massimo visto in un singolo game, mai la somma (2 in G1 + 1 in G2 = 2x; una
   terza copia distinta in G2 = 3x). Gli id ricominciano a ogni game, quindi i game non si mescolano.
3. **Solo vista dell'overlay:** le copie vivono nel tracker (in memoria, per il match in corso,
   limitate) e arrivano all'overlay come `opponentCopies` (solo le carte con più di una copia). Il
   match salvato, lo schema `Match`, la telemetria e la memoria di sideboard non cambiano.
4. **Stima dell'archetipo:** il classificatore pesa quali carte sono state viste, non quante copie (il
   catalogo non ha pesi per copia). Le copie non lo gonfiano; un test lo fissa.
5. Bridge: `card-public` accetta `id` opzionale, `board` `ids` opzionali allineati (null = nessuno),
   entrambi validati e limitati come il resto.

**Conseguenze.** Token e copie-token restano esclusi come prima (stessa memoria per id). Un evento
senza id accanto a uno con id per la stessa carta non aggiunge copie: si mostra il minimo certo.
