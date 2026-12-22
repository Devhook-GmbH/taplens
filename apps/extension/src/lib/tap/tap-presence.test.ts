import { BridgeEnvelopeSchema } from '@taplens/shared/endstep/bridge';
import { describe, expect, it } from 'vitest';
import { claimTap, type PresenceWindow } from './tap-presence';

const fakeWindow = () => {
  const listeners: Array<(event: MessageEvent) => void> = [];
  const posted: Array<{ message: unknown; origin: string }> = [];
  const win: PresenceWindow = {
    postMessage: (message, origin) => posted.push({ message, origin }),
    addEventListener: (_type, listener) => listeners.push(listener),
    location: { origin: 'https://endstep.cc' },
  };
  const deliver = (data: unknown, source: unknown = win) => {
    for (const listener of listeners)
      listener(new MessageEvent('message', { data, source: source as Window }));
  };
  return { win, posted, deliver, listeners };
};

const READY = { source: 'taplens:endstep-tap', version: 1, kind: 'tap-ready' };

describe('claimTap (one tap per page, ADR-0060)', () => {
  it('installs once: a second copy injected into the same page does nothing', () => {
    const { win, posted, listeners } = fakeWindow();
    expect(claimTap(win)).toBe(true);
    expect(claimTap(win)).toBe(false);
    expect(listeners).toHaveLength(1);
    expect(posted).toEqual([{ message: READY, origin: 'https://endstep.cc' }]);
    expect(BridgeEnvelopeSchema.safeParse(READY).success).toBe(true);
  });

  it('answers the greeting of an isolated script started after it (an update), and nothing else', () => {
    const { win, posted, deliver } = fakeWindow();
    claimTap(win);
    posted.length = 0;
    deliver({ source: 'taplens:endstep-tap', version: 1, kind: 'hello' });
    expect(posted.map((p) => p.message)).toEqual([READY]);
    deliver({ source: 'taplens:endstep-tap', version: 1, kind: 'hello' }, null); // another window
    deliver({ source: 'taplens:endstep-tap', version: 2, kind: 'hello' });
    deliver({ source: 'someone-else', version: 1, kind: 'hello' });
    deliver({ source: 'taplens:endstep-tap', version: 1, kind: 'read-decks' });
    deliver('hello');
    deliver(null);
    expect(posted).toHaveLength(1);
  });

  it('never throws into the page when posting fails', () => {
    const { win } = fakeWindow();
    const broken = {
      ...win,
      postMessage: () => {
        throw new Error('window closed');
      },
    };
    expect(() => claimTap(broken)).not.toThrow();
  });
});
