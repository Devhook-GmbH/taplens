import type { Locale } from '@taplens/shared/i18n';

/** Store screenshot captions. English is the master; the others must match its shape. */
const en = {
  shots: {
    overlay: {
      title: 'See what your opponent is on',
      body: "Two columns, live: your exact draw odds on the left, the opponent's cards and likely archetype on the right.",
    },
    draws: {
      title: 'Put it wherever you like',
      body: 'Drag the overlay off the cards that matter, or nudge it with the arrow keys. One click shrinks it to an icon.',
    },
    sideboard: {
      title: 'Your sideboard plan, on time',
      body: 'Between games: what comes in, what goes out and your notes for this matchup.',
    },
    archetype: {
      title: 'Confirm the archetype in one tap',
      body: 'After the match, pick one of the three most likely archetypes, or skip.',
    },
    dashboard: {
      title: 'Know your win rates',
      body: 'History, filters and win rates per deck and archetype, in dark, light or tabletop colours. All on your device.',
    },
  },
  tile: { tagline: 'Magic match tracker', badge: 'Free · data stays on your device' },
  guideNotes:
    'Pyroblast their Terror or the Counterspell on your key turn. Bait counters with Kuldotha Rebirth first.',
};

type Copy = typeof en;
type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

const it: Shape<Copy> = {
  shots: {
    overlay: {
      title: "Scopri cosa gioca l'avversario",
      body: 'Due colonne, in diretta: a sinistra le tue probabilità di pescata esatte, a destra le carte dell’avversario e l’archetipo probabile.',
    },
    draws: {
      title: 'Mettilo dove vuoi',
      body: 'Trascina l’overlay lontano dalle carte che contano, o spostalo con le frecce. Un clic e diventa un’icona.',
    },
    sideboard: {
      title: 'Il tuo piano di sideboard, al momento giusto',
      body: 'Tra un game e l’altro: cosa entra, cosa esce e i tuoi appunti per il matchup.',
    },
    archetype: {
      title: "Conferma l'archetipo con un tocco",
      body: 'A fine match scegli tra i tre archetipi più probabili, oppure salta.',
    },
    dashboard: {
      title: 'Conosci i tuoi winrate',
      body: 'Storico, filtri e winrate per mazzo e archetipo, con tema scuro, chiaro o tavolo. Tutto sul tuo dispositivo.',
    },
  },
  tile: { tagline: 'Tracker partite di Magic', badge: 'Gratis · i dati restano sul dispositivo' },
  guideNotes:
    'Pyroblast sul Terror o sul Counterspell nel turno chiave. Prima esca i counter con Kuldotha Rebirth.',
};

const de: Shape<Copy> = {
  shots: {
    overlay: {
      title: 'Sieh, was dein Gegner spielt',
      body: 'Zwei Spalten, live: links deine exakten Ziehchancen, rechts die Karten des Gegners und sein wahrscheinlicher Archetyp.',
    },
    draws: {
      title: 'Platzier es, wo du willst',
      body: 'Zieh das Overlay weg von den wichtigen Karten oder schieb es mit den Pfeiltasten. Ein Klick macht es zum Icon.',
    },
    sideboard: {
      title: 'Dein Sideboard-Plan, genau rechtzeitig',
      body: 'Zwischen den Spielen: was rein-, was rausgeht und deine Notizen zum Matchup.',
    },
    archetype: {
      title: 'Archetyp mit einem Tipp bestätigen',
      body: 'Nach dem Match einen der drei wahrscheinlichsten Archetypen wählen – oder überspringen.',
    },
    dashboard: {
      title: 'Kenne deine Winrates',
      body: 'Verlauf, Filter und Winrates pro Deck und Archetyp, im dunklen, hellen oder Spieltisch-Design. Alles auf deinem Gerät.',
    },
  },
  tile: { tagline: 'Magic-Match-Tracker', badge: 'Kostenlos · Daten bleiben auf dem Gerät' },
  guideNotes:
    'Pyroblast auf ihren Terror oder den Counterspell im Schlüsselzug. Counter zuerst mit Kuldotha Rebirth ködern.',
};

const fr: Shape<Copy> = {
  shots: {
    overlay: {
      title: 'Voyez ce que joue votre adversaire',
      body: 'Deux colonnes, en direct : à gauche vos probabilités de pioche exactes, à droite les cartes adverses et l’archétype probable.',
    },
    draws: {
      title: 'Placez-le où vous voulez',
      body: 'Faites glisser l’overlay loin des cartes qui comptent, ou déplacez-le avec les flèches. Un clic le réduit à une icône.',
    },
    sideboard: {
      title: 'Votre plan de sideboard, au bon moment',
      body: 'Entre deux parties : ce qui entre, ce qui sort et vos notes pour ce matchup.',
    },
    archetype: {
      title: "Confirmez l'archétype d'un geste",
      body: 'Après le match, choisissez parmi les trois archétypes les plus probables, ou passez.',
    },
    dashboard: {
      title: 'Connaissez vos winrates',
      body: 'Historique, filtres et winrate par deck et archétype, en thème sombre, clair ou table de jeu. Tout sur votre appareil.',
    },
  },
  tile: { tagline: 'Tracker de parties Magic', badge: "Gratuit · données sur l'appareil" },
  guideNotes:
    'Pyroblast sur leur Terror ou le Counterspell au tour clé. Attirez les contres avec Kuldotha Rebirth.',
};

const es: Shape<Copy> = {
  shots: {
    overlay: {
      title: 'Descubre qué juega tu rival',
      body: 'Dos columnas, en directo: a la izquierda tus probabilidades de robo exactas, a la derecha las cartas del rival y su arquetipo probable.',
    },
    draws: {
      title: 'Ponlo donde quieras',
      body: 'Arrastra el overlay lejos de las cartas importantes o muévelo con las flechas. Un clic lo reduce a un icono.',
    },
    sideboard: {
      title: 'Tu plan de sideboard, a tiempo',
      body: 'Entre partidas: qué entra, qué sale y tus notas para este emparejamiento.',
    },
    archetype: {
      title: 'Confirma el arquetipo con un toque',
      body: 'Al acabar el match, elige uno de los tres arquetipos más probables, u omítelo.',
    },
    dashboard: {
      title: 'Conoce tus winrates',
      body: 'Historial, filtros y winrate por mazo y arquetipo, con tema oscuro, claro o mesa. Todo en tu dispositivo.',
    },
  },
  tile: { tagline: 'Tracker de partidas de Magic', badge: 'Gratis · datos en tu dispositivo' },
  guideNotes:
    'Pyroblast a su Terror o al Counterspell en el turno clave. Atrae los counters con Kuldotha Rebirth.',
};

export const COPY: Readonly<Record<Locale, Shape<Copy>>> = { en, it, de, fr, es };
export type ShotKey = keyof Copy['shots'];
