import * as z from 'zod/mini';
import { useEnglishErrors } from '../zod.ts';
import { placeholdersOf } from './format.ts';
import { LOCALES, type Locale } from './locales.ts';

/**
 * Translation contracts (build/test time). The English dictionary is the master: its shape (keys,
 * array lengths) and the `{placeholder}` names inside every string define what each translation
 * must provide. Compile time: `Messages<typeof en>`; build/test time: `messagesSchema(en)` re-checks
 * the same plus placeholders and empty strings, so a broken translation fails the build.
 */

export const LocaleSchema = z.enum(LOCALES);
export const LocalePreferenceSchema = z.union([z.literal('auto'), LocaleSchema]);

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** Zod schema derived from the master dictionary. */
export const messagesSchema = (master: unknown): z.ZodMiniType => {
  if (typeof master === 'string') {
    const expected = placeholdersOf(master);
    return z.string().check(
      z.refine((s: string) => s.trim().length > 0, { message: 'empty translation' }),
      z.refine((s: string) => sameSet(placeholdersOf(s), expected), {
        message: `placeholders must be exactly [${expected.join(', ')}]`,
      }),
    );
  }
  if (Array.isArray(master)) {
    const items = master.map(messagesSchema);
    return z.tuple(items as [z.ZodMiniType, ...z.ZodMiniType[]]);
  }
  if (master && typeof master === 'object') {
    return z.strictObject(Object.fromEntries(Object.entries(master).map(([k, v]) => [k, messagesSchema(v)])));
  }
  throw new TypeError('dictionaries may only contain strings, arrays and objects');
};

/** Human-readable problems of one translation against the master ("de: hero.title.1: missing"). */
export const translationIssues = (master: unknown, candidate: unknown, label: string): string[] => {
  useEnglishErrors();
  const result = messagesSchema(master).safeParse(candidate);
  if (result.success) return [];
  return result.error.issues.map((issue) => {
    const path = issue.path.join('.') || '(root)';
    if (issue.code === 'unrecognized_keys') return `${label}: ${path}: unknown keys ${issue.keys.join(', ')}`;
    if (issue.code === 'invalid_type' && issue.input === undefined) return `${label}: ${path}: missing`;
    if ((issue.code === 'too_small' || issue.code === 'too_big') && issue.origin === 'array') {
      const size = issue.code === 'too_small' ? issue.minimum : issue.maximum;
      return `${label}: ${path}: must have exactly ${String(size)} items`;
    }
    return `${label}: ${path}: ${issue.message}`;
  });
};

export class TranslationError extends Error {
  constructor(
    readonly surface: string,
    readonly issues: readonly string[],
  ) {
    super(`[i18n:${surface}] incomplete translations:\n${issues.map((i) => `  • ${i}`).join('\n')}`);
    this.name = 'TranslationError';
  }
}

/**
 * Fails fast (build hooks, tests) unless every supported locale is present and complete.
 * `dictionaries.en` must be the master itself.
 */
export const assertCompleteTranslations = (
  surface: string,
  dictionaries: Readonly<Partial<Record<Locale, unknown>>>,
): void => {
  const master = dictionaries.en;
  if (master === undefined) throw new TranslationError(surface, ['en: master dictionary missing']);
  const issues = LOCALES.flatMap((locale) =>
    dictionaries[locale] === undefined
      ? [`${locale}: dictionary missing`]
      : translationIssues(master, dictionaries[locale], locale),
  );
  if (issues.length > 0) throw new TranslationError(surface, issues);
};
