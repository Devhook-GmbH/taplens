/**
 * Is the background the same build as this page (ADR-0037)? Extension pages are read from disk when
 * they open, but the background service worker keeps running the build it started with until the
 * extension is reloaded: after an unpacked build is rebuilt (or an update that has not restarted the
 * worker yet), a new page can talk to an old background. Its handlers then miss messages or read
 * other shapes ("Your plans could not be loaded", a guide saved empty). The page asks once:
 *  - 'same': same build;
 *  - 'background-stale': another build answered, or none could (no handler: older than this check);
 *    reloading the extension restarts the background;
 *  - 'page-stale': this page outlived its extension (reloaded or updated meanwhile): reload the page;
 *  - 'unknown': the question itself failed otherwise; nothing is claimed.
 */
export type BuildState = 'same' | 'background-stale' | 'page-stale' | 'unknown';

/** Chrome and Firefox wording when no listener answered a runtime message. */
const NO_HANDLER =
  /no response|message port closed|receiving end does not exist|could not establish connection/i;
const ORPHANED = /extension context invalidated/i;

export const checkBackgroundBuild = async (ask: () => Promise<unknown>, own: string): Promise<BuildState> => {
  try {
    const answer = await ask();
    if (typeof answer !== 'string') return 'background-stale';
    return answer === own ? 'same' : 'background-stale';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (ORPHANED.test(message)) return 'page-stale';
    return NO_HANDLER.test(message) ? 'background-stale' : 'unknown';
  }
};
