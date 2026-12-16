import type { PickedCard } from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

const step =
  'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-ink-50/10 font-mono text-base text-ink-100 transition hover:bg-ink-50/5 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * One side of a sideboard plan, picked on the deck's own cards (ADR-0036): − and + per card, from
 * none up to the copies the deck has. A card the deck no longer has can only be taken off.
 */
export const CardPicker = ({
  s,
  legend,
  rows,
  sign,
  empty,
  onStep,
}: {
  s: Strings;
  legend: string;
  rows: readonly PickedCard[];
  sign: '+' | '−';
  empty: string;
  onStep: (name: string, delta: 1 | -1) => void;
}) => (
  <fieldset className="min-w-0 rounded-xl border border-ink-50/8 p-2">
    <legend className="px-1 text-xs font-semibold text-ink-200">{legend}</legend>
    {rows.length === 0 ? (
      <p className="p-1 text-xs text-ink-300">{empty}</p>
    ) : (
      <ul className="max-h-80 divide-y divide-ink-50/5 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2 py-1 text-sm">
            <button
              type="button"
              className={step}
              aria-label={interpolate(s.pickRemove, { card: r.name })}
              disabled={r.count === 0}
              onClick={() => onStep(r.name, -1)}
            >
              −
            </button>
            <span
              className={`w-12 shrink-0 text-center font-mono text-xs tabular-nums ${r.count > 0 ? 'font-semibold text-lens-300' : 'text-ink-300'}`}
            >
              {r.count > 0 ? `${sign}${r.count}` : '0'}
              <span className="text-ink-300">/{r.available}</span>
            </span>
            <button
              type="button"
              className={step}
              aria-label={interpolate(s.pickAdd, { card: r.name })}
              disabled={r.count >= r.available || r.missing}
              onClick={() => onStep(r.name, 1)}
            >
              +
            </button>
            <span className={`min-w-0 flex-1 truncate ${r.count > 0 ? 'text-ink-50' : 'text-ink-200'}`}>
              {r.name}
              {r.missing && <span className="ml-1 text-xs text-warn-400">({s.pickMissing})</span>}
            </span>
          </li>
        ))}
      </ul>
    )}
  </fieldset>
);
