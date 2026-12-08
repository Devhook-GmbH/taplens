import { LOCALES } from '@taplens/shared/i18n';
import { assertCompleteTranslations } from '@taplens/shared/i18n/schema';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { demoOverlayModel } from '../demo-model';
import { Overlay } from '../Overlay';
import { overlayLabels } from './index';

describe('overlay i18n', () => {
  it('has every key and placeholder in all five languages', () => {
    expect(() => assertCompleteTranslations('overlay', overlayLabels)).not.toThrow();
  });

  it.each(LOCALES)('renders interpolated labels in %s', (locale) => {
    render(<Overlay model={demoOverlayModel} locale={locale} />);
    expect(screen.getByRole('region', { name: overlayLabels[locale].region })).toBeInTheDocument();
    expect(document.body.textContent).toContain(overlayLabels[locale].game.replace('{n}', '2'));
    expect(document.body.textContent).not.toMatch(/\{n\}/);
  });
});
