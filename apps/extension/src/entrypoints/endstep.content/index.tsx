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
import { browserLanguages, parsePreference } from '../../lib/i18n';
import { sendMessage } from '../../lib/messaging';
import {
  activeDeckId,
  localePreference,
  overlayCollapsed,
  overlayPosition,
  themePreference,
} from '../../lib/settings';
import { createEndstepTracking } from '../../lib/tracking/endstep-tracking';
import { OverlayApp } from './OverlayApp';

const report = (level: 'info' | 'warn' | 'error', code: string, message: string) =>
  // The background may be restarting or the extension reloaded: diagnostics are best-effort.
  void sendMessage('diagnostics:log', { level, code, message }).catch(() => undefined);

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
    const detector = new MatchDetector(document);
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: (match) => sendMessage('match:save', match),
      setArchetype: (id, opponentArchetypeId) =>
        sendMessage('match:set-archetype', { id, opponentArchetypeId }),
      activeDeck: () => sendMessage('deck:active', undefined),
      onActiveDeckChange: (callback) => activeDeckId.watch(() => callback()),
      captureDeck: (input) => sendMessage('deck:capture-match', input),
      recognizeDeck: (input) => sendMessage('deck:match-live', input),
      syncDeckLibrary: (decks) => sendMessage('deck:sync-library', [...decks]),
      indexDecks: (decks) => sendMessage('deck:index', [...decks]),
      report,
    });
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
            onError={(error, info) =>
              report('error', 'overlay.render-failed', renderFailure(error, info.componentStack))
            }
          >
            <OverlayApp
              game={tracking.game}
              library={tracking.library}
              spectator={tracking.spectator}
              sideboard={{ suggest: (input) => sendMessage('sideboard:suggest', input) }}
              catalogue={catalogue}
              confirmation={{
                store: tracking.confirmation,
                confirm: (id) => void tracking.confirm(id),
                dismiss: () => tracking.dismiss(),
              }}
              preference={overlayCollapsed}
              position={overlayPosition}
              deck={tracking.deck}
              language={localePreference}
              languages={languages}
              theme={themePreference}
              onError={(step, error) =>
                report(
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

    ui.mount();
  },
});
