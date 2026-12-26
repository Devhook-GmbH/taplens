import type { Archetype, Match } from '@taplens/shared';
import { FORMATS, formatDisplayName } from '@taplens/shared/formats';
import { interpolate, type Locale, plural } from '@taplens/shared/i18n';
import { isCustomArchetype, MAX_CUSTOM_ARCHETYPE_NAME } from '@taplens/shared/other-archetype';
import { useId, useRef, useState } from 'react';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

/** Managing the player's own opponent deck names (ADR-0055); background messages in production. */
export interface CustomArchetypesApi {
  /** Refused with a reason: 'taken' = another deck of that format already has the name. */
  renameCustomArchetype(input: { id: string; name: string }): Promise<{ ok: boolean; reason?: string }>;
  /** Its matches move to "Other", its guides are deleted. */
  deleteCustomArchetype(id: string): Promise<void>;
}

const control = 'min-h-11 rounded-xl border border-ink-50/10 bg-ink-800 px-3 text-sm text-ink-50';
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/12 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400 disabled:cursor-not-allowed disabled:opacity-60';
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/**
 * Sideboard → Opponent decks: the names the player gave unlisted opponent decks, under a heading per
 * format: rename (same id, so its matches, guides and learnt swaps follow) or delete (its matches go
 * to "Other"). A name no match uses says so, and its deletion moves nothing. Device only.
 */
export const CustomArchetypesSection = ({
  s,
  locale,
  headingId,
  archetypes,
  matches,
  api,
  onChanged,
}: {
  s: Strings;
  locale: Locale;
  headingId: string;
  archetypes: readonly Archetype[];
  matches: readonly Match[];
  api: CustomArchetypesApi;
  /** A name changed or went: reload the names and the history. */
  onChanged: () => Promise<void>;
}) => {
  const named = archetypes
    .filter((a) => isCustomArchetype(a.id))
    .sort(
      (a, b) =>
        FORMATS.indexOf(a.format as (typeof FORMATS)[number]) -
          FORMATS.indexOf(b.format as (typeof FORMATS)[number]) || a.name.localeCompare(b.name),
    );
  const formats = [...new Set(named.map((a) => a.format))];
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-2xl border border-ink-50/8 bg-ink-900 p-4"
    >
      <h2
        ref={heading}
        id={headingId}
        tabIndex={-1}
        className="font-display text-base font-semibold text-ink-50 outline-none"
      >
        {s.customTitle}
      </h2>
      <p className="text-sm text-ink-300">{s.customHint}</p>
      {named.length === 0 ? (
        <p className="text-sm text-ink-300">{s.customEmpty}</p>
      ) : (
        formats.map((format) => (
          <div key={format}>
            <h3
              id={`${headingId}-${format}`}
              className="pt-2 text-xs font-semibold tracking-wide text-ink-300 uppercase"
            >
              {formatDisplayName(format)}
            </h3>
            <ul aria-labelledby={`${headingId}-${format}`} className="divide-y divide-ink-50/8">
              {named
                .filter((a) => a.format === format)
                .map((a) => (
                  <Row
                    key={a.id}
                    s={s}
                    locale={locale}
                    archetype={a}
                    count={matches.filter((m) => m.opponentArchetypeId === a.id).length}
                    api={api}
                    onChanged={onChanged}
                    // The row is gone: the focus lands on the section, not on the page.
                    onDeleted={() => heading.current?.focus()}
                  />
                ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
};

const Row = ({
  s,
  locale,
  archetype,
  count,
  api,
  onChanged,
  onDeleted,
}: {
  s: Strings;
  locale: Locale;
  archetype: Archetype;
  count: number;
  api: CustomArchetypesApi;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}) => {
  const id = useId();
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const renameRef = useRef<HTMLButtonElement>(null);
  const back = () => {
    setMode('view');
    setError('');
    // The row's own button gets the focus back once it is rendered again.
    setTimeout(() => renameRef.current?.focus(), 0);
  };
  const run = async (action: () => Promise<boolean>) => {
    setBusy(true);
    try {
      if (await action()) {
        await onChanged();
        return true;
      }
    } catch {
      setError(s.loadError);
    } finally {
      setBusy(false);
    }
    return false;
  };
  const rename = (name: string) =>
    run(async () => {
      const result = await api.renameCustomArchetype({ id: archetype.id, name });
      if (!result.ok) setError(result.reason === 'taken' ? s.customTaken : s.loadError);
      return result.ok;
    }).then((ok) => ok && back());

  return (
    <li className="space-y-2 py-3">
      {mode === 'rename' ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const name = new FormData(e.currentTarget).get('name');
            if (typeof name === 'string' && name.trim()) void rename(name);
          }}
        >
          <label htmlFor={id} className="grid gap-1 text-xs text-ink-300">
            {s.deckName}
            <input
              ref={focusOnMount}
              id={id}
              name="name"
              className={control}
              defaultValue={archetype.name}
              maxLength={MAX_CUSTOM_ARCHETYPE_NAME}
              autoComplete="off"
              aria-describedby={error ? `${id}-error` : undefined}
              onKeyDown={(e) => e.key === 'Escape' && back()}
            />
          </label>
          <button type="submit" className={button} disabled={busy}>
            {s.save}
          </button>
          <button type="button" className={button} onClick={back}>
            {s.cancel}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="grid min-w-0">
            <span className="font-medium break-words text-ink-50">{archetype.name}</span>
            <span className="text-xs text-ink-300">
              {count === 0
                ? s.customNoMatches
                : plural(locale, count, { one: s.matchesCountOne, other: s.matchesCount })}
            </span>
          </p>
          {mode === 'view' && (
            <div className="flex gap-2">
              <button
                ref={renameRef}
                type="button"
                className={button}
                aria-label={`${s.rename}: ${archetype.name}`}
                onClick={() => setMode('rename')}
              >
                {s.rename}
              </button>
              <button
                type="button"
                className={button}
                aria-label={`${s.delete}: ${archetype.name}`}
                onClick={() => setMode('delete')}
              >
                {s.delete}
              </button>
            </div>
          )}
        </div>
      )}
      {mode === 'delete' && (
        <fieldset aria-label={`${s.delete}: ${archetype.name}`} className="space-y-2">
          <p ref={focusOnMount} tabIndex={-1} className="text-sm text-ink-200 outline-none">
            {count === 0
              ? interpolate(s.customDeleteAskNone, { name: archetype.name })
              : plural(
                  locale,
                  count,
                  { one: s.customDeleteAskOne, other: s.customDeleteAsk },
                  { name: archetype.name },
                )}
          </p>
          <div className="flex gap-2">
            <button type="button" className={button} onClick={back}>
              {s.cancel}
            </button>
            <button
              type="button"
              disabled={busy}
              className="min-h-11 cursor-pointer rounded-full bg-flare-400 px-4 text-sm font-semibold text-ink-950 hover:bg-flare-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flare-400 disabled:opacity-60"
              onClick={() =>
                void run(() => api.deleteCustomArchetype(archetype.id).then(() => true)).then(
                  (ok) => ok && onDeleted(),
                )
              }
            >
              {s.delete}
            </button>
          </div>
        </fieldset>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-ink-100">
          {error}
        </p>
      )}
    </li>
  );
};
