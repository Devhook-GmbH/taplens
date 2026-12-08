import type { Messages, Locale as SharedLocale } from '@taplens/shared/i18n';
import type { en } from './en';

/** Shape every landing translation must match: derived from the English master, never hand-written. */
export type Dictionary = Messages<typeof en>;
export type Locale = SharedLocale;
export type Feature = Dictionary['features']['items'][number];
export type Faq = Dictionary['faq']['items'][number];
export type Plan = Dictionary['pricing']['free'] | Dictionary['pricing']['pro'];
export type LegalDocument = Dictionary['legal']['privacy'] | Dictionary['legal']['cookie'];
