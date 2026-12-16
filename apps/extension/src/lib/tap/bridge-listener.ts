import {
  BRIDGE_SOURCE,
  type BridgeDeckIndexEntry,
  BridgeEnvelopeSchema,
  type BridgeExternalDeck,
} from '@taplens/shared/endstep/bridge';
import type { PublicGameMessage } from '@taplens/shared/endstep/protocol';

export interface TapHandlers {
  onMessages(messages: readonly PublicGameMessage[]): void;
  onUnsupportedProtocol(): void;
  /** The viewer's own saved decks (ADR-0022); absent = ignored. */
  onDeckLibrary?(decks: readonly BridgeExternalDeck[]): void;
  /** The viewer's deck list without cards (ADR-0026); absent = ignored. */
  onDeckIndex?(decks: readonly BridgeDeckIndexEntry[]): void;
  /** The client id of the deck the viewer selected to play (ADR-0030); absent = ignored. */
  onDeckSelected?(id: string): void;
}

/**
 * Isolated-world end of the bridge: accepts only messages posted by this very window, to its own
 * origin, tagged by the tap, and re-validated against the strict bridge schema (unknown keys,
 * oversized values or unexpected kinds are dropped without a trace).
 */
export const listenToTap = (win: Window, handlers: TapHandlers): (() => void) => {
  const onMessage = (event: MessageEvent) => {
    if (event.source !== win || event.origin !== win.location.origin) return;
    const data: unknown = event.data;
    if (typeof data !== 'object' || data === null || (data as { source?: unknown }).source !== BRIDGE_SOURCE)
      return;
    const parsed = BridgeEnvelopeSchema.safeParse(data);
    if (!parsed.success) return;
    if (parsed.data.kind === 'messages') handlers.onMessages(parsed.data.messages);
    else if (parsed.data.kind === 'deck-library') handlers.onDeckLibrary?.(parsed.data.decks);
    else if (parsed.data.kind === 'deck-index') handlers.onDeckIndex?.(parsed.data.decks);
    else if (parsed.data.kind === 'deck-selected') handlers.onDeckSelected?.(parsed.data.id);
    else handlers.onUnsupportedProtocol();
  };
  win.addEventListener('message', onMessage);
  return () => win.removeEventListener('message', onMessage);
};
