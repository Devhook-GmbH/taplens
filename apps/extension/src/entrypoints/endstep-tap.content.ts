import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { installWebSocketTap } from '../lib/tap/websocket-tap';

/**
 * MAIN-world half of the endstep.cc adapter (ADR-0015): must run before the page creates its game
 * socket. Kept dependency-free (no Zod, no React): the projection is plain TypeScript.
 */
export default defineContentScript({
  matches: [...ENDSTEP_MATCH_PATTERNS],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    installWebSocketTap(window);
  },
});
