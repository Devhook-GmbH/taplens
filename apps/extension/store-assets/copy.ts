import type { Locale } from '@taplens/shared/i18n';

/** Store screenshot captions. English is the master; the others must match its shape. */
const en = {
  shots: {
    overlay: {
      title: 'See what your opponent is on',
      body: 'Every public card they play, counted live, with the archetype it points to.',
    },
    draws: {
      title: 'Exact draw odds in game 1',
      body: 'Computed from your own decklist and the cards you have already seen. Nothing hidden.',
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
      body: 'History, win rates per deck and archetype, on the play vs on the draw. All on your device.',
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
      body: "Ogni carta pubblica che gioca, contata in diretta, con l'archetipo a cui porta.",
    },
    draws: {
      title: 'Probabilità di pescata esatte nel game 1',
      body: 'Calcolate sulla tua lista e sulle carte che hai già visto. Niente di nascosto.',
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
      body: 'Storico, winrate per mazzo e archetipo, di mano o di pesca. Tutto sul tuo dispositivo.',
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
      body: 'Jede öffentliche Karte live gezählt, mit dem Archetyp, auf den sie hinweist.',
    },
    draws: {
      title: 'Exakte Ziehchancen in Spiel 1',
      body: 'Berechnet aus deiner Liste und den Karten, die du schon gesehen hast. Nichts Verborgenes.',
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
      body: 'Verlauf, Winrates pro Deck und Archetyp, Anfang vs. Ziehen. Alles auf deinem Gerät.',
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
      body: "Chaque carte publique jouée, comptée en direct, avec l'archétype qu'elle suggère.",
    },
    draws: {
      title: 'Probabilités de pioche exactes en partie 1',
      body: 'Calculées à partir de votre liste et des cartes déjà vues. Rien de caché.',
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
      body: 'Historique, winrate par deck et archétype, en premier ou en pioche. Tout sur votre appareil.',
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
      body: 'Cada carta pública que juega, contada en directo, con el arquetipo al que apunta.',
    },
    draws: {
      title: 'Probabilidades de robo exactas en la partida 1',
      body: 'Calculadas con tu propia lista y las cartas que ya has visto. Nada oculto.',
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
      body: 'Historial, winrate por mazo y arquetipo, empezando o robando. Todo en tu dispositivo.',
    },
  },
  tile: { tagline: 'Tracker de partidas de Magic', badge: 'Gratis · datos en tu dispositivo' },
  guideNotes:
    'Pyroblast a su Terror o al Counterspell en el turno clave. Atrae los counters con Kuldotha Rebirth.',
};

export const COPY: Readonly<Record<Locale, Shape<Copy>>> = { en, it, de, fr, es };
export type ShotKey = keyof Copy['shots'];
