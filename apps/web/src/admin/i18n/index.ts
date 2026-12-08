import type { Locale } from '@taplens/shared/i18n';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import type { AdminStrings } from './types';

export type { AdminStrings } from './types';

/** Every supported locale, checked against the English master at build time and in tests. */
export const adminStrings: Readonly<Record<Locale, AdminStrings>> = { en, it, de, es, fr };
