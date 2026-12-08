import type { Locale } from '@taplens/shared/i18n';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import type { OverlayLabels } from './types';

export type { OverlayLabels } from './types';

/** Every supported locale, checked against the English master by `assertCompleteTranslations`. */
export const overlayLabels: Readonly<Record<Locale, OverlayLabels>> = { en, it, de, es, fr };
export type OverlayLocale = Locale;
