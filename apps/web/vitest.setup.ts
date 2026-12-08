import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';

afterEach(async () => {
  // Only component tests (happy-dom) render; logic tests run in plain Node without a document.
  if (typeof document !== 'undefined') (await import('@testing-library/react')).cleanup();
  vi.restoreAllMocks();
});
