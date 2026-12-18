import { useEffect, useState } from 'react';
import { type Watchable, watchSafely } from '../safe-watch';
import { availableUpdate } from './available-update';

/** The stored version of a held-back store update (ADR-0052): read once, then followed live. */
export type PendingUpdatePort = Watchable<unknown> & { getValue(): Promise<unknown> };

/**
 * The newer version the browser holds back, or null: up to date, nothing stored, a malformed value,
 * or a record the installed update has since made stale. Never throws (a dead context = null).
 */
export const useAvailableUpdate = (pending: PendingUpdatePort, current: string): string | null => {
  const [stored, setStored] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    pending
      .getValue()
      .then((value) => live && setStored(value))
      .catch(() => undefined);
    const unwatch = watchSafely(pending, setStored);
    return () => {
      live = false;
      unwatch();
    };
  }, [pending]);
  return availableUpdate(stored, current);
};
