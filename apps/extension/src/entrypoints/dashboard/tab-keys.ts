/**
 * The tab a key moves to in a horizontal tablist (WAI-ARIA APG, automatic activation): the arrows
 * wrap around, Home and End jump to the ends; any other key moves nowhere (undefined).
 */
export const tabForKey = <T>(tabs: readonly T[], current: T, key: string): T | undefined => {
  const i = tabs.indexOf(current);
  if (key === 'ArrowRight') return tabs[(i + 1) % tabs.length];
  if (key === 'ArrowLeft') return tabs[(i - 1 + tabs.length) % tabs.length];
  if (key === 'Home') return tabs[0];
  if (key === 'End') return tabs.at(-1);
  return undefined;
};
