import type { Locale } from '@taplens/shared/i18n';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import type { ExtensionMessages } from './types';

export type { ExtensionMessages } from './types';

/** Store listing + popup strings for every supported locale (checked at build time and in tests). */
export const extensionMessages: Readonly<Record<Locale, ExtensionMessages>> = { en, it, de, es, fr };

/** Chrome/Firefox `_locales/<lang>/messages.json` content for one locale. */
export const storeMessagesJson = (locale: Locale): string =>
  `${JSON.stringify(
    {
      extName: { message: extensionMessages[locale].store.name },
      extDescription: { message: extensionMessages[locale].store.description },
    },
    null,
    2,
  )}\n`;
