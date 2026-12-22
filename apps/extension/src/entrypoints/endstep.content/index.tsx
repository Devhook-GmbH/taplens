import '../../lib/zod-jitless';
import './style.css';
import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import { resolveLocale } from '@taplens/shared/i18n';
import { OverlayErrorBoundary, overlayLabels } from '@taplens/ui';
import { createRoot, type Root } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { MatchDetector } from '../../lib/detection/match-detector';
import { guardOrphan, isExtensionContextGone, isOrphanFailure } from '../../lib/extension-context';
import { captureHistory } from '../../lib/history/history-capture';
import { browserLanguages, parsePreference } from '../../lib/i18n';
import { sendMessage } from '../../lib/messaging';
import { watchSafely } from '../../lib/safe-watch';
import {
  activeDeckId,
  localePreference,
  overlayCollapsed,
  overlayPosition,
  overlaySize,
  themePreference,
} from '../../lib/settings';
import { createEndstepTracking } from '../../lib/tracking/endstep-tracking';
import { LIVE_CONTENT_SCRIPT } from '../../lib/tracking/reattach';
import { OverlayApp } from './OverlayApp';

const report = (level: 'info' | 'warn' | 'error', code: string, message: string) => {
  // Orphaned (extension updated/reloaded under the page): the log is unreachable and the failure
  // expected, so nothing is sent. Otherwise the background may be restarting: best-effort.
  if (isExtensionContextGone()) return;
  void sendMessage('diagnostics:log', { level, code, message }).catch(() => undefined);
};

/**
 * What failed, enough to find it (error, message, component), never the page: the message is cut,
 * and the logger redacts it again before anything is stored (ADR-0026, Premodern report).
 */
const renderFailure = (error: Error, componentStack?: string | null) => {
  const component = /at (\w+)/.exec(componentStack ?? '')?.[1] ?? '?';
  return `${error.name}: ${String(error.message).slice(0, 160)} (in ${component})`;
};

export default defineContentScript({
  matches: [...ENDSTEP_MATCH_PATTERNS],
  // document_start: the bridge must listen before the MAIN-world tap posts its first game message
  // (a page opened directly on a running game). The overlay itself mounts once the DOM is ready.
  runAt: 'document_start',
  cssInjectionMode: 'ui',

  async main(ctx) {
    // Updated, reloaded or disabled under the open page: retire quietly (overlay removed, tracking
    // and detector stopped) instead of crashing and retrying against a dead runtime.
    const orphan = guardOrphan(ctx);
    // Says that this copy is alive, so the background never injects a second one here (ADR-0060).
    (globalThis as unknown as Record<symbol, unknown>)[LIVE_CONTENT_SCRIPT] = () => !ctx.isInvalid;
    // A page already loaded: injected again after an install or update of the extension (ADR-0060).
    const lateStart = document.readyState !== 'loading';
    const detector = new MatchDetector(document);
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: (match) => sendMessage('match:save', match),
      setArchetype: (id, opponentArchetypeId) =>
        sendMessage('match:set-archetype', { id, opponentArchetypeId }),
      activeDeck: () => sendMessage('deck:active', undefined),
      onActiveDeckChange: (callback) => watchSafely(activeDeckId, () => callback()),
      captureDeck: (input) => sendMessage('deck:capture-match', input),
      recognizeDeck: (input) => sendMessage('deck:match-live', input),
      syncDeckLibrary: (decks) => sendMessage('deck:sync-library', [...decks]),
      indexDecks: (decks) => sendMessage('deck:index', [...decks]),
      takeDraft: () => sendMessage('match:draft-take', undefined),
      claimDraft: (key) => sendMessage('match:draft-claim', key),
      releaseDraft: (key) => sendMessage('match:draft-release', key),
      saveDraft: (draft) => sendMessage('match:draft-save', draft),
      clearDraft: () => sendMessage('match:draft-clear', undefined),
      learnLands: (learnt) =>
        sendMessage(
          'cards:learn-lands',
          learnt.map(([name, land]) => [name, land]),
        ),
      landTypes: () => sendMessage('cards:land-types', undefined),
      opponentKey: (name) => sendMessage('opponent:key', name),
      headToHead: (opponentKey) => sendMessage('match:head-to-head', opponentKey),
      lateStart,
      report,
    });
    // The player's history, page by page, while an import they started runs (ADR-0063).
    const stopHistory = captureHistory({
      win: window,
      importPage: (rows, next) => sendMessage('history:page', { rows: [...rows], next }),
    });
    ctx.onInvalidated(stopHistory);
    detector.subscribe((state) => {
      if (state.kind === 'unmapped') {
        report(
          'warn',
          'detector.contract-unmapped',
          'In-game selectors are not mapped yet; detector is passive.',
        );
      } else if (state.kind === 'contract-broken') {
        report('error', 'detector.contract-broken', `selectors unusable on this page (${state.reason})`);
      }
    });

    if (document.readyState === 'loading') {
      await new Promise<void>((resolve) =>
        document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
      );
    }
    detector.start();

    // The catalogue comes from the background once (local, no network): the classifier runs here.
    const catalogue = { load: () => sendMessage('metagame:catalogue', undefined) };
    const languages = browserLanguages(() => browser.i18n.getUILanguage());
    // Only for the error-boundary fallback text; the overlay itself follows the preference live.
    const initialLocale = resolveLocale(
      parsePreference(await localePreference.getValue().catch(() => 'auto')),
      languages,
    );

    const ui = await createShadowRootUi<Root>(ctx, {
      name: 'taplens-overlay',
      position: 'overlay',
      anchor: 'body',
      append: 'last',
      zIndex: 2147483000,
      isolateEvents: ['keydown', 'keyup', 'keypress'],
      onMount(container) {
        const root = createRoot(container);
        root.render(
          <OverlayErrorBoundary
            label={overlayLabels[initialLocale].unavailable}
            isUnrecoverable={isOrphanFailure}
            onError={(error, info) =>
              isOrphanFailure(error)
                ? orphan.retire()
                : report('error', 'overlay.render-failed', renderFailure(error, info.componentStack))
            }
          >
            <OverlayApp
              game={tracking.game}
              library={tracking.library}
              lands={tracking.lands}
              rivalry={tracking.rivalry}
              spectator={tracking.spectator}
              sideboard={{
                suggest: (input) => sendMessage('sideboard:suggest', input),
                observe: (input) => sendMessage('sideboard:observed', input),
              }}
              catalogue={catalogue}
              customArchetypes={{
                list: () => sendMessage('archetypes:custom', undefined),
                add: (name, format, matchId) =>
                  sendMessage('archetypes:add-custom', { name, format, ...(matchId ? { matchId } : {}) }),
              }}
              confirmation={{
                store: tracking.confirmation,
                confirm: (id) => tracking.confirm(id),
                dismiss: () => tracking.dismiss(),
                choose: (id) => tracking.choose(id),
              }}
              preference={overlayCollapsed}
              position={overlayPosition}
              size={overlaySize}
              onOpenDashboard={() =>
                // Never silent: an orphan retires (only a page reload can open it), anything else is logged.
                void sendMessage('dashboard:open', undefined).catch((error: unknown) =>
                  isOrphanFailure(error)
                    ? orphan.retire()
                    : report('warn', 'dashboard.open-failed', error instanceof Error ? error.message : '?'),
                )
              }
              deck={tracking.deck}
              language={localePreference}
              languages={languages}
              theme={themePreference}
              onError={(step, error) =>
                isOrphanFailure(error)
                  ? orphan.retire()
                  : report(
                      'error',
                      `overlay.${step}-failed`,
                      error instanceof Error ? renderFailure(error, null) : 'non-error thrown',
                    )
              }
            />
          </OverlayErrorBoundary>,
        );
        return root;
      },
      onRemove(root) {
        root?.unmount();
        tracking.dispose();
        detector.stop();
      },
    });

    // Orphaned while starting (the awaits above): the cleanups already ran, nothing to mount into.
    if (ctx.isInvalid) return;
    ui.mount();
  },
});
