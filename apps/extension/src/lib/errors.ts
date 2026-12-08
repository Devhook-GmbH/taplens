/** Typed failures the UI can turn into specific, calm messages (never raw stack traces). */
export class StorageFullError extends Error {
  constructor(cause?: unknown) {
    super('Local storage quota exceeded', { cause });
    this.name = 'StorageFullError';
  }
}

/** IndexedDB/Dexie surface quota problems under several names depending on the browser path. */
export const isQuotaError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const inner = (error as { inner?: unknown }).inner;
  return (
    error.name === 'QuotaExceededError' ||
    (error.name === 'AbortError' && inner instanceof Error && inner.name === 'QuotaExceededError') ||
    (inner instanceof Error && inner.name === 'QuotaExceededError')
  );
};
