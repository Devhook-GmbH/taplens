import { LOCALES } from '@taplens/shared/i18n';
import { assertCompleteTranslations } from '@taplens/shared/i18n/schema';
import { overlayLabels } from '@taplens/ui/i18n';
import { describe, expect, it } from 'vitest';
import { extensionMessages, storeMessagesJson } from './index';

describe('extension locales', () => {
  it('has every key and placeholder in all five languages (popup, store, overlay)', () => {
    expect(() => assertCompleteTranslations('extension', extensionMessages)).not.toThrow();
    expect(() => assertCompleteTranslations('overlay', overlayLabels)).not.toThrow();
  });

  it.each(LOCALES)('generates a valid Chrome Web Store listing for %s within store limits', (locale) => {
    const json = JSON.parse(storeMessagesJson(locale));
    expect(Object.keys(json)).toEqual(['extName', 'extDescription']);
    expect(json.extName.message.length).toBeLessThanOrEqual(75);
    expect(json.extDescription.message.length).toBeLessThanOrEqual(132);
    expect(json.extName.message).toContain('TapLens');
    // Trademark rule: "Endstep" only in compatibility statements, never in the name.
    expect(json.extName.message.toLowerCase()).not.toContain('endstep');
  });
});
