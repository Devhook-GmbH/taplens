/**
 * Comparison key of a card name. The game client, decklists pasted by players, Scryfall and our
 * catalogue spell the same card differently: case, typographic vs ASCII apostrophes, a double-faced
 * card by its front face or by "Front // Back". Dependency-free: runs in the in-game bundle.
 */
export const cardKey = (name: string): string => {
  const ascii = name
    .normalize('NFKC')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('en');
  const split = ascii.indexOf(' // ');
  return split > 0 ? ascii.slice(0, split) : ascii;
};

/**
 * Every key a card may go by, for matching the player's own cards against their list: the full name
 * first (front face for "Front // Back"), then each face alone, so "Fire // Ice", "Fire/Ice" and
 * "Fire" meet, and a double-faced card shown by either face finds its entry. Accents and dashes are
 * folded too ("Lim-Dûl" = "Lim-Dul"). Never used as a stored key (cardKey is).
 */
export const cardFaceKeys = (name: string): string[] => {
  const fold = (s: string) =>
    cardKey(
      s
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[‐‑–—]/g, '-'),
    );
  // Faces split on every '/': cardKey trims each part and empty parts drop out, so "//", " / " and "/"
  // all separate faces (a plain split: no whitespace-hungry pattern, CodeQL js/polynomial-redos).
  return [...new Set([name, ...name.split('/')].map(fold).filter((key) => key.length > 0))];
};

/** Basic lands say nothing about a deck or an archetype: weighted (almost) to zero by every matcher. */
const BASIC_LANDS = new Set(
  ['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'].flatMap((b) => [b, `snow-covered ${b}`]),
);
export const isBasicLand = (name: string): boolean => BASIC_LANDS.has(cardKey(name));
