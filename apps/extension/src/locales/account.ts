import type { Locale } from '@taplens/shared/i18n';
import { deAccount } from './account/de';
import { enAccount } from './account/en';
import { esAccount } from './account/es';
import { frAccount } from './account/fr';
import { itAccount } from './account/it';
import type { AccountMessages } from './types';

/** Account panel strings (ADR-0017), imported only by the lazily loaded account panel. */
export const accountMessages: Readonly<Record<Locale, AccountMessages>> = {
  en: enAccount,
  it: itAccount,
  de: deAccount,
  es: esAccount,
  fr: frAccount,
};
