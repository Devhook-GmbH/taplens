import type { Match } from '@taplens/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { pickOption } from '../../components/test-utils';
import { extensionMessages } from '../../locales';
import { RatingTrend } from './RatingTrend';

const s = extensionMessages.en.dashboard;
const match = (day: number, format: Match['format'], rating?: number, provisional = false): Match => ({
  id: `00000000-0000-4000-8000-${String(day).padStart(12, '0')}`,
  startedAt: `2026-12-${String(day).padStart(2, '0')}T20:00:00.000Z`,
  format,
  games: [],
  ...(rating === undefined ? {} : { rating: { rating, provisional } }),
});

describe('<RatingTrend /> (ADR-0063)', () => {
  it('draws the rating as each ranked match started, one format at a time', async () => {
    const user = userEvent.setup();
    render(
      <RatingTrend
        s={s}
        locale="en"
        matches={[match(1, 'pauper', 1600), match(2, 'pauper', 1622.4, true), match(3, 'modern', 1400)]}
      />,
    );
    expect(screen.getByRole('img', { name: 'Pauper: 1600 → 1622 over 2 ranked matches' })).toBeVisible();
    expect(screen.getByText(/\(provisional\)/)).toBeVisible();
    await pickOption(user, screen.getByRole('combobox', { name: 'Format' }), 'Modern');
    expect(screen.getByRole('img', { name: 'Modern: 1400 → 1400 over 1 ranked match' })).toBeVisible();
  });

  it('shows nothing until a ranked match has a rating', () => {
    const { container } = render(<RatingTrend s={s} locale="en" matches={[match(1, 'pauper')]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
