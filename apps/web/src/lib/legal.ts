import type { Dictionary } from '../i18n';

/** One section of a legal document, as the dictionaries define it. */
export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly items: readonly string[];
}

/** "Last updated" of the legal pages as published today. */
export const LEGAL_UPDATED = '2026-12-16';
/**
 * "Last updated" of the privacy policy once the optional account ships (ADR-0017): the date of the
 * account text. If that text changes, or legal review amends it before the flag goes on, bump it.
 */
export const PRIVACY_WITH_ACCOUNT_UPDATED = '2026-12-16';

/** Section "2. … your data stays on your device": gains the account exception when sync is on. */
const LOCAL_FIRST_SECTION = 1;

/**
 * The sections of a legal page. The privacy policy describes the optional account (section 10, plus
 * the exception in section 2) only when the account really exists (`PUBLIC_ACCOUNT_SYNC`), so the
 * policy and the feature are switched on together by the same GitHub Variable.
 */
export const legalDocument = (
  dict: Dictionary,
  document: 'privacy' | 'cookie',
  accountSync: boolean,
): { readonly sections: readonly LegalSection[]; readonly updated: string } => {
  const base: readonly LegalSection[] = dict.legal[document].sections;
  if (document !== 'privacy' || !accountSync) return { sections: base, updated: LEGAL_UPDATED };
  const account = dict.legal.privacyAccount;
  return {
    sections: [
      ...base.map((section, i) =>
        i === LOCAL_FIRST_SECTION
          ? { ...section, paragraphs: [...section.paragraphs, account.localFirstNote] }
          : section,
      ),
      account.section,
    ],
    updated: PRIVACY_WITH_ACCOUNT_UPDATED,
  };
};
