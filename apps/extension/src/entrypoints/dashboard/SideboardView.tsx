import { type KeyboardEvent, type ReactNode, useId, useRef } from 'react';
import type { ExtensionMessages } from '../../locales';
import { tabForKey } from './tab-keys';

type Strings = ExtensionMessages['dashboard'];

export const SIDEBOARD_TABS = ['guides', 'import', 'names'] as const;
export type SideboardTab = (typeof SIDEBOARD_TABS)[number];

/**
 * The Sideboard view: the guides per matchup, the AI-assisted import of a written guide (ADR-0066),
 * and the names the player gave unlisted opponent decks (ADR-0055, moved here from Settings: they are
 * the opponents the guides are written against, not a preference). One tab per task, so each gets
 * the whole page; without the names, guides and import only. All panels stay mounted and the
 * inactive ones are `hidden`: a guide being written keeps its unsaved picks and notes while the
 * player checks an opponent's name or pastes an import.
 */
export const SideboardView = ({
  s,
  tab,
  onTab,
  guides,
  ai,
  names,
}: {
  s: Strings;
  tab: SideboardTab;
  onTab: (tab: SideboardTab) => void;
  guides: ReactNode;
  ai: ReactNode;
  /** The opponent deck names; null = not offered (no tab). */
  names: ReactNode | null;
}) => {
  const id = useId();
  const refs = useRef(new Map<SideboardTab, HTMLButtonElement>());
  const tabs = names === null ? SIDEBOARD_TABS.filter((t) => t !== 'names') : SIDEBOARD_TABS;
  const panel = { guides, import: ai, names };
  const label = { guides: s.tabGuides, import: s.tabAiImport, names: s.tabOpponentDecks };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = tabForKey(tabs, tab, e.key);
    if (!next) return;
    e.preventDefault();
    onTab(next);
    refs.current.get(next)?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label={s.navSideboard} className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t}
            ref={(el) => {
              if (el) refs.current.set(t, el);
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`${id}-panel-${t}`}
            tabIndex={tab === t ? 0 : -1}
            className={`min-h-11 cursor-pointer rounded-full px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-lens-400 ${
              tab === t ? 'bg-ink-50/8 font-semibold text-ink-50' : 'text-ink-300 hover:text-ink-100'
            }`}
            onClick={() => onTab(t)}
            onKeyDown={onKey}
          >
            {label[t]}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div
          key={t}
          role="tabpanel"
          id={`${id}-panel-${t}`}
          aria-labelledby={`${id}-tab-${t}`}
          hidden={tab !== t}
          className="space-y-4"
        >
          {panel[t]}
        </div>
      ))}
    </>
  );
};
