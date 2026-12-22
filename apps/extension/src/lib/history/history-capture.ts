import { BRIDGE_SOURCE, BRIDGE_VERSION, HISTORY_NEXT_KIND } from '@taplens/shared/endstep/bridge';
import type { HistoryRow } from '@taplens/shared/endstep/history-projection';
import { listenToTap } from '../tap/bridge-listener';

/** One page of the player's history a second at most: far below the client's own request limits. */
export const HISTORY_PAGE_GAP_MS = 1_000;

export interface HistoryCaptureDeps {
  readonly win: Window;
  /** Hands a page to the background; true = an import runs and wants the next page. */
  readonly importPage: (rows: readonly HistoryRow[], next: string | null) => Promise<boolean>;
  readonly wait?: (ms: number) => Promise<void>;
}

/**
 * The isolated end of a history import (ADR-0063): each page of the player's history the client
 * loads goes to the background, which keeps it only while an import the player started runs; then,
 * a second later, this asks the tap for the next page, until the last one or until the import ends.
 * One chain at a time: a page the client loads meanwhile joins it.
 */
export const captureHistory = (deps: HistoryCaptureDeps): (() => void) => {
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let chain = 0;
  let stopped = false;
  const stop = listenToTap(deps.win, {
    onMessages: () => undefined,
    onUnsupportedProtocol: () => undefined,
    onHistoryPage(rows, next) {
      const ticket = ++chain;
      deps
        .importPage(rows, next)
        .then(async (more) => {
          if (!more || !next) return;
          await wait(HISTORY_PAGE_GAP_MS);
          if (stopped || ticket !== chain) return; // stopped, or another page took over
          deps.win.postMessage(
            { source: BRIDGE_SOURCE, version: BRIDGE_VERSION, kind: HISTORY_NEXT_KIND, cursor: next },
            deps.win.location.origin,
          );
        })
        .catch(() => undefined);
    },
  });
  return () => {
    stopped = true;
    stop();
  };
};
