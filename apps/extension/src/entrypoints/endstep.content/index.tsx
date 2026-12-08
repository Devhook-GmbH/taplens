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
import { localePreference, overlayCollapsed } from '../../lib/settings';
import { OverlayApp } from './OverlayApp';

const report = (level: 'info' | 'warn' | 'error', code: string, message: string) =>
  // The background may be restarting or the extension reloaded: diagnostics are best-effort.
  void sendMessage('diagnostics:log', { level, code, message }).catch(() => undefined);

export default defineContentScript({
  matches: [...ENDSTEP_MATCH_PATTERNS],
  runAt: 'document_idle',
  cssInjectionMode: 'ui',

  async main(ctx) {
    const detector = new MatchDetector(document.body);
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
    detector.start();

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
            onError={(error) => report('error', 'overlay.render-failed', error.name)}
          >
            <OverlayApp
              detector={detector}
              preference={overlayCollapsed}
              language={localePreference}
              languages={languages}
            />
          </OverlayErrorBoundary>,
        );
        return root;
      },
      onRemove(root) {
        root?.unmount();
        detector.stop();
      },
    });

    ui.mount();
  },
});
