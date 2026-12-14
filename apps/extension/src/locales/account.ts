import type { Locale } from '@taplens/shared/i18n';
import { deAccount } from './de';
import { enAccount } from './en';
import { esAccount } from './es';
import { frAccount } from './fr';
import { itAccount } from './it';
import type { AccountMessages } from './types';

/** Account panel strings (ADR-0017), imported only by the lazily loaded account panel. */
export const accountMessages: Readonly<Record<Locale, AccountMessages>> = {
  en: enAccount,
  it: itAccount,
  de: deAccount,
  es: esAccount,
  fr: frAccount,
};
