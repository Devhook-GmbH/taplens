/**
 * Runtime half of the translation contract (no Zod): placeholder extraction and interpolation.
 * The validation half lives in `./schema` and only runs in builds and tests.
 */

/** Widened shape of a master dictionary (string literals → string, tuples stay tuples). */
export type Messages<T> = T extends string
  ? string
  : T extends readonly unknown[]
    ? { readonly [K in keyof T]: Messages<T[K]> }
    : T extends object
      ? { readonly [K in keyof T]: Messages<T[K]> }
      : never;

const PLACEHOLDER = /\{([a-zA-Z][a-zA-Z0-9]*)\}/g;

/** Sorted, de-duplicated placeholder names of a template ("Game {n}" → ["n"]). */
export const placeholdersOf = (template: string): string[] =>
  [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1] as string))].sort();

/** Replaces `{name}` with params; unknown placeholders are left visible rather than silently dropped. */
export const interpolate = (
  template: string,
  params: Readonly<Record<string, string | number>> = {},
): string =>
  template.replace(PLACEHOLDER, (whole, name: string) => (name in params ? String(params[name]) : whole));

const pluralRules = new Map<string, Intl.PluralRules>();

/**
 * The two forms a dictionary carries for a count: CLDR's "one" (1 in en/it/de/es; 0 and 1 in fr)
 * or "other" (every other category, e.g. French and Italian "many" for 1 000 000).
 */
export const pluralCategory = (locale: string, n: number): 'one' | 'other' => {
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    pluralRules.set(locale, rules);
  }
  return rules.select(n) === 'one' ? 'one' : 'other';
};

/** A count's template in the form `locale` wants ("1 match", "3 matches"), interpolated with `{n}` and params. */
export const plural = (
  locale: string,
  n: number,
  forms: { readonly one: string; readonly other: string },
  params: Readonly<Record<string, string | number>> = {},
): string => interpolate(forms[pluralCategory(locale, n)], { ...params, n });
