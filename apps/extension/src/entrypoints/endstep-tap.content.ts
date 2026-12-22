import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { installFetchTap } from '../lib/tap/fetch-tap';
import { claimTap } from '../lib/tap/tap-presence';
import { installWebSocketTap } from '../lib/tap/websocket-tap';

/**
 * MAIN-world half of the endstep.cc adapter (ADR-0015, ADR-0025): must run before the page creates
 * its game socket and asks for its match details. Kept dependency-free (no Zod, no React): the
 * projections are plain TypeScript.
 */
export default defineContentScript({
  matches: [...ENDSTEP_MATCH_PATTERNS],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    // Already tapped (the page outlived an update of the extension): one tap per page (ADR-0060).
    if (!claimTap(window)) return;
    installWebSocketTap(window);
    installFetchTap(window);
  },
});
