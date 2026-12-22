import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  isActionSocketUrl,
  isGameSocketUrl,
  isViewerAction,
  MAX_BRIDGE_MESSAGES,
  type NonCardObjects,
  type PublicGameMessage,
  projectFrame,
  projectOutgoingFrame,
  type ReplayGuard,
  replayGuard,
} from '@taplens/shared/endstep/protocol';

/** At most one "the viewer acted" message this often: actions come at every priority pass. */
export const ACTED_EVERY_MS = 2_000;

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
 * - Reconnects (ADR-0031): the sockets of one match (same path) share a replay guard, so the events
 *   a reconnected socket replays are posted once; a long projection is posted in several envelopes.
 * - Outgoing (ADR-0025, ADR-0053): after the native `send` has sent the frame untouched, the viewer's
 *   own answer to the sideboarding prompt is read (option positions only); every other outgoing frame
 *   is dropped by a cheap pattern test, unparsed. The client sends that answer on its main socket,
 *   never on the game one: the main socket's `send` is read the same way, its incoming frames never.
 *   Any game action of the viewer (its type tested, nothing read) also says that this page plays the
 *   match: the client shows each match in every open tab of the account (ADR-0060).
 * - Unsupported protocol version ⇒ the listener removes itself and tracking stops, silently.
 * - Never throws into the page and never writes to the console.
 */
export const installWebSocketTap = (win: TapWindow): void => {
  const Native = win.WebSocket;
  let disabled = false;
  let lastActed = Number.NEGATIVE_INFINITY;

  /** One replay guard per match stream (socket path), across its reconnects. */
  const guards = new Map<string, ReplayGuard>();

  const post = (payload: object) => {
    try {
      win.postMessage({ source: BRIDGE_SOURCE, version: BRIDGE_VERSION, ...payload }, win.location.origin);
    } catch {
      // A closed or navigating window: nothing to do.
    }
  };

  /** The viewer's sideboarding answer among a socket's outgoing frames (sent first, then read). */
  const readAnswers = (socket: WebSocket) => {
    const nativeSend = socket.send;
    socket.send = function tappedSend(
      this: WebSocket,
      data: string | ArrayBufferLike | Blob | ArrayBufferView,
    ) {
      // biome-ignore lint/complexity/noArguments: forward exactly what the page passed.
      const result = Reflect.apply(nativeSend, this, arguments);
      if (!disabled) {
        try {
          const messages: PublicGameMessage[] = [];
          const answer = projectOutgoingFrame(data);
          if (answer) messages.push(answer);
          const now = Date.now();
          if (now - lastActed >= ACTED_EVERY_MS && isViewerAction(data)) {
            lastActed = now;
            messages.push({ kind: 'viewer-acted' });
          }
          if (messages.length > 0) post({ kind: 'messages', messages });
        } catch {
          // Never let tracking affect the game.
        }
      }
      return result;
    };
  };

  const listen = (socket: WebSocket, path: string) => {
    const nonCards: NonCardObjects = new Set();
    if (guards.size > 50) guards.clear();
    const guard = guards.get(path) ?? replayGuard();
    guards.set(path, guard);
    const onMessage = (event: MessageEvent) => {
      if (disabled) {
        socket.removeEventListener('message', onMessage);
        return;
      }
      try {
        const projection = projectFrame(event.data, nonCards, guard);
        if (projection.kind === 'messages')
          for (let i = 0; i < projection.messages.length; i += MAX_BRIDGE_MESSAGES)
            post({ kind: 'messages', messages: projection.messages.slice(i, i + MAX_BRIDGE_MESSAGES) });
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
    readAnswers(socket);
  };

  win.WebSocket = new Proxy(Native, {
    construct(target, args, newTarget) {
      const socket = Reflect.construct(target, args, newTarget) as WebSocket;
      try {
        const url = String(args[0]);
        if (disabled) return socket;
        if (isGameSocketUrl(url)) listen(socket, new URL(url).pathname);
        else if (isActionSocketUrl(url)) readAnswers(socket);
      } catch {
        // Unusual URL objects: leave the socket alone.
      }
      return socket;
    },
  });
};
