import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  type BridgeDeckIndexEntry,
  BridgeEnvelopeSchema,
  type BridgeExternalDeck,
  PublicGameMessageSchema,
} from '@taplens/shared/endstep/bridge';
import type { HistoryRow, Ladder } from '@taplens/shared/endstep/history-projection';
import { MAX_BRIDGE_MESSAGES, type PublicGameMessage } from '@taplens/shared/endstep/protocol';

export interface TapHandlers {
  onMessages(messages: readonly PublicGameMessage[]): void;
  onUnsupportedProtocol(): void;
  /** The viewer's own saved decks (ADR-0022); absent = ignored. */
  onDeckLibrary?(decks: readonly BridgeExternalDeck[]): void;
  /** The viewer's deck list without cards (ADR-0026); absent = ignored. */
  onDeckIndex?(decks: readonly BridgeDeckIndexEntry[]): void;
  /** The client id of the deck the viewer selected to play (ADR-0030); absent = ignored. */
  onDeckSelected?(id: string): void;
  /** Messages of a projection the strict schema refused, by kind only (diagnostics); absent = ignored. */
  onRejected?(kinds: readonly string[]): void;
  /** The tap runs in this page and reports the viewer's own actions (ADR-0060); absent = ignored. */
  onTapReady?(): void;
  /** The player's own ladder standing, per format (ADR-0063); absent = ignored. */
  onLadders?(ladders: readonly Ladder[]): void;
  /** A page of the player's match history (ADR-0063); absent = ignored. */
  onHistoryPage?(rows: readonly HistoryRow[], next: string | null): void;
}

/**
 * Isolated-world end of the bridge: accepts only messages posted by this very window, to its own
 * origin, tagged by the tap, and re-validated against the strict bridge schema (unknown keys,
 * oversized values or unexpected kinds are dropped). A message the schema refuses is dropped alone:
 * the others of its projection still count, each validated on its own (one off-contract message of a
 * full state must not take the sideboarding prompt that came with it, ADR-0047).
 */
export const listenToTap = (win: Window, handlers: TapHandlers): (() => void) => {
  const onMessage = (event: MessageEvent) => {
    if (event.source !== win || event.origin !== win.location.origin) return;
    const data: unknown = event.data;
    if (typeof data !== 'object' || data === null || (data as { source?: unknown }).source !== BRIDGE_SOURCE)
      return;
    const parsed = BridgeEnvelopeSchema.safeParse(data);
    if (!parsed.success) {
      // Only the messages may be at fault: the envelope itself stays exact (no other key, this version).
      const { version, kind, messages } = data as { version?: unknown; kind?: unknown; messages?: unknown };
      if (version !== BRIDGE_VERSION || kind !== 'messages' || !Array.isArray(messages)) return;
      if (Object.keys(data).length !== 4 || messages.length > MAX_BRIDGE_MESSAGES) return;
      const valid: PublicGameMessage[] = [];
      const rejected: string[] = [];
      for (const message of messages) {
        const one = PublicGameMessageSchema.safeParse(message);
        if (one.success) valid.push(one.data);
        else rejected.push(String((message as { kind?: unknown } | null)?.kind).slice(0, 24));
      }
      if (rejected.length > 0) handlers.onRejected?.(rejected);
      if (valid.length > 0) handlers.onMessages(valid);
      return;
    }
    if (parsed.data.kind === 'messages') handlers.onMessages(parsed.data.messages);
    else if (parsed.data.kind === 'deck-library') handlers.onDeckLibrary?.(parsed.data.decks);
    else if (parsed.data.kind === 'deck-index') handlers.onDeckIndex?.(parsed.data.decks);
    else if (parsed.data.kind === 'deck-selected') handlers.onDeckSelected?.(parsed.data.id);
    else if (parsed.data.kind === 'tap-ready') handlers.onTapReady?.();
    else if (parsed.data.kind === 'history-page')
      handlers.onHistoryPage?.(parsed.data.rows, parsed.data.next);
    else if (parsed.data.kind === 'ladders') handlers.onLadders?.(parsed.data.ladders);
    else handlers.onUnsupportedProtocol();
  };
  win.addEventListener('message', onMessage);
  return () => win.removeEventListener('message', onMessage);
};
