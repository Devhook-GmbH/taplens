export interface OverlayLabels {
  readonly expand: string;
  readonly collapse: string;
  readonly idle: string;
  readonly idleHint: string;
  readonly game: (n: number) => string;
  readonly onThePlay: string;
  readonly onTheDraw: string;
  readonly opponentTab: string;
  readonly drawsTab: string;
  readonly likelyArchetype: string;
  readonly cardsSeen: string;
  readonly noCardsYet: string;
  readonly nextDraw: string;
  readonly library: (n: number) => string;
  readonly copiesLeft: (n: number) => string;
}

export const overlayLabels = {
  en: {
    expand: 'Open TapLens',
    collapse: 'Collapse TapLens',
    idle: 'Waiting for a match',
    idleHint: 'TapLens starts tracking as soon as a game begins.',
    game: (n) => `Game ${n}`,
    onThePlay: 'On the play',
    onTheDraw: 'On the draw',
    opponentTab: 'Opponent',
    drawsTab: 'My draws',
    likelyArchetype: 'Likely archetype',
    cardsSeen: 'Cards seen',
    noCardsYet: 'No cards seen yet',
    nextDraw: 'Next draw',
    library: (n) => `${n} cards in library`,
    copiesLeft: (n) => `${n} left`,
  },
  it: {
    expand: 'Apri TapLens',
    collapse: 'Riduci TapLens',
    idle: 'In attesa di una partita',
    idleHint: 'TapLens inizia a tracciare appena parte una partita.',
    game: (n) => `Game ${n}`,
    onThePlay: 'Di mano',
    onTheDraw: 'Di pesca',
    opponentTab: 'Avversario',
    drawsTab: 'Mie pescate',
    likelyArchetype: 'Archetipo probabile',
    cardsSeen: 'Carte viste',
    noCardsYet: 'Nessuna carta vista',
    nextDraw: 'Prossima pescata',
    library: (n) => `${n} carte nel grimorio`,
    copiesLeft: (n) => `${n} rimaste`,
  },
} as const satisfies Record<string, OverlayLabels>;

export type OverlayLocale = keyof typeof overlayLabels;
