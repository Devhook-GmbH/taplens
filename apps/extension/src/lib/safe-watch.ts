/** Anything with a WXT-storage-like `watch` (storage items and the ports the UI receives). */
export interface Watchable<T> {
  watch(callback: (value: T) => void): () => void;
}

/**
 * Watch a storage item without letting a dead extension context throw out of the subscription or,
 * later, out of its cleanup: after an update or reload of the extension, `storage.onChanged`
 * add/removeListener throw "Extension context invalidated." — inside a React effect cleanup that
 * would crash the overlay tree. The returned cleanup never throws.
 */
export const watchSafely = <T>(item: Watchable<T>, callback: (value: T) => void): (() => void) => {
  let unwatch: () => void;
  try {
    unwatch = item.watch(callback);
  } catch {
    return () => undefined; // no live updates: the value read once stays
  }
  return () => {
    try {
      unwatch();
    } catch {
      // The listener died with the extension context.
    }
  };
};
