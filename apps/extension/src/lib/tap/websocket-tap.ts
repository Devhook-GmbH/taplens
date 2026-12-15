import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  isGameSocketUrl,
  type NonCardObjects,
  projectFrame,
  projectOutgoingFrame,
} from '@taplens/shared/endstep/protocol';

/** The slice of `window` the tap needs (a fake in tests). */
export interface TapWindow {
  WebSocket: typeof WebSocket;
  postMessage(message: unknown, targetOrigin: string): void;
  readonly location: { readonly origin: string };
}

/**
 * Passive, read-only tap on the endstep.cc game socket (ADR-0015), installed in the page's MAIN
 * world at document_start so it sees the socket being created.
 *
 * - Wraps the constructor with a Proxy: every socket is created by the native constructor exactly
 *   as the page asked; nothing is sent, delayed, modified or re-ordered.
 * - Only sockets matching the game-stream contract get one extra `message` listener; auth, lobby
 *   and profile sockets are never listened to.
 * - Each frame goes through the strict allow-list projection BEFORE the bridge: only public game
 *   facts are posted, to this page's own origin. Each socket remembers its game's tokens and other
 *   non-card objects (ids only, inside the page), so they are never reported as cards.
 * - Outgoing (ADR-0025): on the game socket only, after the native `send` has sent the frame
 *   untouched, the viewer's own answer to the sideboarding prompt is read (option positions only);
 *   every other outgoing frame is dropped by a cheap pattern test, unparsed.
 * - Unsupported protocol version ⇒ the listener removes itself and tracking stops, silently.
 * - Never throws into the page and never writes to the console.
 */
export const installWebSocketTap = (win: TapWindow): void => {
  const Native = win.WebSocket;
  let disabled = false;

  const post = (payload: object) => {
    try {
      win.postMessage({ source: BRIDGE_SOURCE, version: BRIDGE_VERSION, ...payload }, win.location.origin);
    } catch {
      // A closed or navigating window: nothing to do.
    }
  };

  const listen = (socket: WebSocket) => {
    const nonCards: NonCardObjects = new Set();
    const onMessage = (event: MessageEvent) => {
      if (disabled) {
        socket.removeEventListener('message', onMessage);
        return;
      }
      try {
        const projection = projectFrame(event.data, nonCards);
        if (projection.kind === 'messages') post({ kind: 'messages', messages: projection.messages });
        else if (projection.kind === 'unsupported-protocol') {
          disabled = true;
          socket.removeEventListener('message', onMessage);
          post({ kind: 'unsupported-protocol' });
        }
      } catch {
        // Never let tracking affect the game.
      }
    };
    socket.addEventListener('message', onMessage);

    const nativeSend = socket.send;
    socket.send = function tappedSend(
      this: WebSocket,
      data: string | ArrayBufferLike | Blob | ArrayBufferView,
    ) {
      // biome-ignore lint/complexity/noArguments: forward exactly what the page passed.
      const result = Reflect.apply(nativeSend, this, arguments);
      if (!disabled) {
        try {
          const answer = projectOutgoingFrame(data);
          if (answer) post({ kind: 'messages', messages: [answer] });
        } catch {
          // Never let tracking affect the game.
        }
      }
      return result;
    };
  };

  win.WebSocket = new Proxy(Native, {
    construct(target, args, newTarget) {
      const socket = Reflect.construct(target, args, newTarget) as WebSocket;
      try {
        if (!disabled && isGameSocketUrl(String(args[0]))) listen(socket);
      } catch {
        // Unusual URL objects: leave the socket alone.
      }
      return socket;
    },
  });
};
