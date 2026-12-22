import {
  type Archetype,
  type Deck,
  FormatSchema,
  formatDisplayName,
  type GameResult,
  type HistoryFilter,
  type Match,
} from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { isOtherArchetype } from '@taplens/shared/other-archetype';
import { Select, type SelectOption } from '../../components/Select';
import type { ExtensionMessages } from '../../locales';
import { diffLabel } from './DecksPanel';

type Strings = ExtensionMessages['dashboard'];
type Key = 'deckId' | 'deckRevisionId' | 'format' | 'opponentArchetypeId' | 'result' | 'stakes';
const ANY = '*';
const RESULTS: readonly GameResult[] = ['win', 'loss', 'draw'];

/** Format names are proper nouns ("Penny Dreadful"), the same in every language. */
export const formatLabel = (f: string) => formatDisplayName(f);
export const resultLabel = (s: Strings, r: GameResult | undefined) =>
  r === 'win' ? s.resultWin : r === 'loss' ? s.resultLoss : r === 'draw' ? s.resultDraw : s.resultNone;

/** Sets or clears one filter; picking another deck clears the revision (it belongs to a deck). */
export const updateFilter = (filter: HistoryFilter, key: Key, value: string): HistoryFilter => {
  const next: Record<string, string> = { ...(filter as Record<string, string>) };
  if (value === ANY) delete next[key];
  else next[key] = value;
  if (key === 'deckId') delete next.deckRevisionId;
  return next as HistoryFilter;
};

/**
 * Filters of the history as pills (custom comboboxes), the applied ones repeated as removable chips,
 * and one "Reset filters". Revision is offered once a deck with recorded card changes is picked.
 */
export const FilterBar = ({
  s,
  filter,
  onChange,
  decks,
  matches,
  archetypes,
}: {
  s: Strings;
  filter: HistoryFilter;
  onChange: (filter: HistoryFilter) => void;
  decks: readonly Deck[];
  matches: readonly Match[];
  archetypes: readonly Archetype[];
}) => {
  const deck = decks.find((d) => d.id === filter.deckId);
  const revisions = deck?.revisions ?? [];
  const archetypeName = (id: string) =>
    isOtherArchetype(id) ? s.otherArchetype : (archetypes.find((a) => a.id === id)?.name ?? id);
  const seenArchetypes = [
    ...new Set(matches.flatMap((m) => (m.opponentArchetypeId ? [m.opponentArchetypeId] : []))),
  ]
    .map((id) => ({ value: id, label: archetypeName(id) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const all = { value: ANY, label: s.all };
  const pills: Array<{ key: Key; label: string; options: SelectOption<string>[]; disabled?: boolean }> = [
    {
      key: 'deckId',
      label: s.filterDeck,
      options: [all, { value: '', label: s.noDeck }, ...decks.map((d) => ({ value: d.id, label: d.name }))],
    },
    {
      key: 'deckRevisionId',
      label: s.filterRevision,
      disabled: revisions.length === 0,
      options: [
        all,
        { value: '', label: s.savedList },
        ...revisions.map((r) => ({ value: r.id, label: diffLabel(r) })),
      ],
    },
    {
      key: 'format',
      label: s.filterFormat,
      options: [all, ...FormatSchema.options.map((f) => ({ value: f, label: formatLabel(f) }))],
    },
    { key: 'opponentArchetypeId', label: s.filterArchetype, options: [all, ...seenArchetypes] },
    {
      key: 'result',
      label: s.filterResult,
      options: [all, ...RESULTS.map((r) => ({ value: r, label: resultLabel(s, r) }))],
    },
    // Ranked or casual (ADR-0062): offered once a match says which.
    {
      key: 'stakes',
      label: s.filterStakes,
      disabled: !matches.some((m) => m.ranked !== undefined),
      options: [all, { value: 'ranked', label: s.stakesRanked }, { value: 'casual', label: s.stakesCasual }],
    },
  ];
  const applied = pills.filter((p) => filter[p.key] !== undefined);
  const valueLabel = (p: (typeof pills)[number]) =>
    p.options.find((o) => o.value === filter[p.key])?.label ?? String(filter[p.key]);

  return (
    <div className="space-y-2">
      <fieldset>
        <legend className="sr-only">{s.filters}</legend>
        <div className="flex flex-wrap items-center gap-2">
          {pills.map((p) => (
            <Select
              key={p.key}
              variant="pill"
              label={p.label}
              value={filter[p.key] ?? ANY}
              options={p.options}
              onChange={(value) => onChange(updateFilter(filter, p.key, value))}
              active={filter[p.key] !== undefined}
              disabled={p.disabled ?? false}
              className="max-w-full"
            />
          ))}
          {applied.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="min-h-10 cursor-pointer rounded-full px-3 text-sm text-ink-300 underline-offset-2 hover:text-ink-50 hover:underline focus-visible:outline-2 focus-visible:outline-lens-400"
            >
              {s.resetFilters}
            </button>
          )}
        </div>
      </fieldset>
      {applied.length > 0 && (
        <ul aria-label={s.activeFilters} className="flex flex-wrap gap-2">
          {applied.map((p) => {
            const text = `${p.label}: ${valueLabel(p)}`;
            return (
              <li key={p.key}>
                <button
                  type="button"
                  aria-label={interpolate(s.removeFilter, { filter: text })}
                  onClick={() => onChange(updateFilter(filter, p.key, ANY))}
                  className="inline-flex min-h-8 max-w-72 cursor-pointer items-center gap-1.5 rounded-full bg-lens-400/12 py-1 pr-2 pl-3 text-xs text-ink-100 hover:bg-lens-400/20 focus-visible:outline-2 focus-visible:outline-lens-400"
                >
                  <span className="truncate">{text}</span>
                  <svg viewBox="0 0 16 16" className="size-3.5 shrink-0 text-ink-300" aria-hidden="true">
                    <path
                      d="m4.5 4.5 7 7M11.5 4.5l-7 7"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
