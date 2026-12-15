import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';

/**
 * Updating, reloading or disabling the extension leaves the content scripts of tabs already open
 * running against a dead runtime ("orphaned"): Chrome does not stop them, and every extension API
 * call then throws "Extension context invalidated.". Only a page reload brings TapLens back, so these
 * failures are an expected lifecycle event — never retried, never reported — and a signal to retire.
 */

const INVALIDATED = /extension context invalidated/i;

/** The extension behind this script is gone (Chrome clears `runtime.id` when the context dies). */
export const isExtensionContextGone = (): boolean => {
  try {
    return browser.runtime?.id == null;
  } catch {
    return true;
  }
};

/** `error`, or the error it wraps (`cause`), is the browser's invalidated-context error. */
export const isContextInvalidatedError = (error: unknown): boolean => {
  let current = error;
  for (let depth = 0; depth < 3 && current instanceof Error; depth++) {
    if (INVALIDATED.test(current.message)) return true;
    current = current.cause;
  }
  return false;
};

/**
 * A failure only a page reload can cure. Once the runtime is gone every failure counts: none of
 * them can be retried usefully, and none could be reported anyway (the diagnostic log is behind it).
 */
export const isOrphanFailure = (error: unknown): boolean =>
  isContextInvalidatedError(error) || isExtensionContextGone();

export interface OrphanGuard {
  /**
   * Retire this content script now: WXT removes its UI and runs every `ctx.onInvalidated` cleanup.
   * Deferred, so a failure caught while React is committing never unmounts the root synchronously.
   */
  retire(): void;
}

/**
 * Retires the content script as soon as its extension is gone. Chrome never tells an orphaned script,
 * and WXT notices only when `ctx.isInvalid` is read (its getter checks `runtime.id`), so the liveness
 * is polled — one property read — and `retire()` acts at once on an invalidated-context failure.
 */
export const guardOrphan = (ctx: ContentScriptContext, everyMs = 2_000): OrphanGuard => {
  const timer = setInterval(() => {
    if (ctx.isInvalid) clearInterval(timer);
  }, everyMs);
  ctx.onInvalidated(() => clearInterval(timer));
  return {
    retire() {
      setTimeout(() => {
        // `isInvalid` already retires when `runtime.id` is gone; the error alone is proof enough too.
        if (!ctx.isInvalid) ctx.abort('Extension context invalidated');
      }, 0);
    },
  };
};
