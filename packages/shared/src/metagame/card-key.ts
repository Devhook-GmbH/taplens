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

/** Basic lands say nothing about a deck or an archetype: weighted (almost) to zero by every matcher. */
const BASIC_LANDS = new Set(
  ['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'].flatMap((b) => [b, `snow-covered ${b}`]),
);
export const isBasicLand = (name: string): boolean => BASIC_LANDS.has(cardKey(name));
