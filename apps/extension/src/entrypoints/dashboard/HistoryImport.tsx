import { interpolate } from '@taplens/shared/i18n';
import { useEffect, useRef, useState } from 'react';
import type { ImportStatus } from '../../lib/history/history-import';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

export interface HistoryImportApi {
  start(): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<ImportStatus | null>;
}

const POLL_MS = 2_000;
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400';

/**
 * "Import past matches from endstep.cc" (ADR-0063): arms the import and opens the client's history;
 * while it runs, how far it got (refreshed every POLL_MS), and the matches it added appear.
 */
export const HistoryImport = ({
  s,
  api,
  onImported,
}: {
  s: Strings;
  api: HistoryImportApi;
  onImported: () => Promise<void>;
}) => {
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const seen = useRef(-1);
  const running = status !== null && !status.done && status.until > Date.now();
  useEffect(() => {
    let live = true;
    const read = () =>
      api
        .status()
        .then((next) => {
          if (!live) return;
          setStatus(next);
          const total = (next?.added ?? 0) + (next?.completed ?? 0);
          if (seen.current >= 0 && total !== seen.current) void onImported();
          seen.current = total;
        })
        .catch(() => undefined);
    void read();
    const timer = running ? setInterval(read, POLL_MS) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [api, running, onImported]);

  const counts = status && {
    read: String(status.read),
    added: String(status.added),
    completed: String(status.completed),
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-300">{s.historyImportHint}</p>
      <button
        type="button"
        className={button}
        onClick={() =>
          void (running ? api.stop() : api.start())
            .then(() => api.status().then(setStatus))
            .catch(() => undefined)
        }
      >
        {running ? s.historyImportStop : s.historyImport}
      </button>
      {counts && (
        <p role="status" className="text-sm text-ink-200">
          {interpolate(status?.done ? s.historyImportDone : s.historyImportProgress, counts)}
        </p>
      )}
    </div>
  );
};
