import { LOCALES } from '@taplens/shared/i18n';
import { describe, expect, it } from 'vitest';
import { dictionaries } from '../i18n';
import { LEGAL_UPDATED, legalDocument, PRIVACY_WITH_ACCOUNT_UPDATED } from './legal';

describe('legal documents and the optional account (ADR-0017)', () => {
  for (const locale of LOCALES) {
    const dict = dictionaries[locale];

    describe(locale, () => {
      it('without the flag, publishes the privacy policy exactly as written, with no account', () => {
        const { sections, updated } = legalDocument(dict, 'privacy', false);
        expect(sections).toEqual(dict.legal.privacy.sections);
        expect(updated).toBe(LEGAL_UPDATED);
        expect(sections.map((s) => s.heading)).not.toContain(dict.legal.privacyAccount.section.heading);
        expect(JSON.stringify(sections)).not.toContain(dict.legal.privacyAccount.localFirstNote);
      });

      it('with the flag, adds section 10 and the exception to the local-first principle', () => {
        const { sections, updated } = legalDocument(dict, 'privacy', true);
        const base = dict.legal.privacy.sections;
        expect(updated).toBe(PRIVACY_WITH_ACCOUNT_UPDATED);
        expect(sections).toHaveLength(base.length + 1);
        expect(sections.at(-1)).toEqual(dict.legal.privacyAccount.section);
        expect(sections.at(-1)?.heading).toMatch(/^10\. /);
        // Section 2 ("your data stays on your device") keeps its text and gains the exception.
        expect(sections[1]?.heading).toMatch(/^2\. /);
        expect(sections[1]?.paragraphs).toEqual([
          ...(base[1]?.paragraphs ?? []),
          dict.legal.privacyAccount.localFirstNote,
        ]);
        expect(dict.legal.privacyAccount.localFirstNote).toContain('10');
        // Every other section is untouched.
        sections.slice(0, base.length).forEach((section, i) => {
          if (i !== 1) expect(section).toEqual(base[i]);
        });
      });

      it('covers every account fact the privacy rules require, as many items as the English master', () => {
        const items = dict.legal.privacyAccount.section.items;
        expect(items).toHaveLength(dictionaries.en.legal.privacyAccount.section.items.length);
        const text = items.join(' ');
        for (const fact of ['Supabase', 'Resend', '6', '14']) expect(text).toContain(fact);
      });

      it('never changes the cookie policy', () => {
        expect(legalDocument(dict, 'cookie', true)).toEqual(legalDocument(dict, 'cookie', false));
        expect(legalDocument(dict, 'cookie', true).sections).toEqual(dict.legal.cookie.sections);
      });
    });
  }
});
