import './style.css';
import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import { OverlayErrorBoundary } from '@taplens/ui';
import { createRoot, type Root } from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { MatchDetector } from '../../lib/detection/match-detector';
import { sendMessage } from '../../lib/messaging';
import { overlayCollapsed } from '../../lib/settings';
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

    const locale = navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en';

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
            label={
              locale === 'it' ? 'TapLens non è disponibile al momento' : 'TapLens is temporarily unavailable'
            }
            onError={(error) => report('error', 'overlay.render-failed', error.name)}
          >
            <OverlayApp detector={detector} locale={locale} preference={overlayCollapsed} />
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
