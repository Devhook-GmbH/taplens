import type { FormatName } from '../schemas/formats.ts';
import type { Match } from '../schemas/match.ts';

export interface RatingPoint {
  readonly startedAt: string;
  readonly rating: number;
  readonly provisional: boolean;
}

/**
 * The player's own rating as each ranked match started (ADR-0063, this device only), by format,
 * oldest first. Matches without a rating (casual, older, not read) are left out.
 */
export const ratingSeries = (matches: readonly Match[]): Map<FormatName, RatingPoint[]> => {
  const series = new Map<FormatName, RatingPoint[]>();
  for (const m of [...matches].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    if (!m.rating || m.format === 'other') continue;
    const list = series.get(m.format) ?? [];
    list.push({
      startedAt: m.startedAt,
      rating: m.rating.rating,
      provisional: m.rating.provisional === true,
    });
    series.set(m.format, list);
  }
  return series;
};
