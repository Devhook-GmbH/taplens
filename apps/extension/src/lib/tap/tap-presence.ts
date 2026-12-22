import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  TAP_HELLO_KIND,
  TAP_READY_KIND,
} from '@taplens/shared/endstep/protocol';

/** The slice of `window` the presence needs (a fake in tests). */
export interface PresenceWindow {
  postMessage(message: unknown, targetOrigin: string): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  readonly location: { readonly origin: string };
}

/** Marks a page that already runs the tap (registry symbol: the same one in every copy of the tap). */
const MARK = Symbol.for('taplens.endstep-tap');

/**
 * One tap per page (ADR-0060). The MAIN-world tap outlives an update or a reload of the extension (the
 * page keeps it), while the browser may inject the tap again (Firefox does, into open tabs): a second
 * copy would wrap the socket constructor twice and post every game message twice. Returns false, doing
 * nothing, when a tap of this extension already runs in the page.
 *
 * The tap then says it is there, and that it reports the viewer's own actions: once now, and to every
 * isolated script that greets it (one started before it, or injected again after an update). Only a
 * message of this very window, tagged as ours, is answered; it carries nothing but its kind.
 */
export const claimTap = (win: PresenceWindow): boolean => {
  const slot = win as unknown as Record<symbol, unknown>;
  if (slot[MARK] === true) return false;
  Object.defineProperty(win, MARK, { value: true });
  const ready = () => {
    try {
      win.postMessage(
        { source: BRIDGE_SOURCE, version: BRIDGE_VERSION, kind: TAP_READY_KIND },
        win.location.origin,
      );
    } catch {
      // A closed or navigating window: nothing to do.
    }
  };
  win.addEventListener('message', (event: MessageEvent) => {
    const data: unknown = event.data;
    if (event.source !== (win as unknown) || typeof data !== 'object' || data === null) return;
    const { source, version, kind } = data as { source?: unknown; version?: unknown; kind?: unknown };
    if (source === BRIDGE_SOURCE && version === BRIDGE_VERSION && kind === TAP_HELLO_KIND) ready();
  });
  ready();
  return true;
};
