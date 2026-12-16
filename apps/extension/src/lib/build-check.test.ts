import { describe, expect, it } from 'vitest';
import { checkBackgroundBuild } from './build-check';

describe('checkBackgroundBuild', () => {
  it('is the same build when the background answers this id', async () => {
    expect(await checkBackgroundBuild(async () => 'abc', 'abc')).toBe('same');
  });

  it('flags a background of another build', async () => {
    expect(await checkBackgroundBuild(async () => 'old', 'new')).toBe('background-stale');
  });

  it('flags a background that predates the check (no handler, no answer)', async () => {
    expect(await checkBackgroundBuild(async () => undefined, 'new')).toBe('background-stale');
    for (const message of [
      'No response',
      'The message port closed before a response was received.',
      'Could not establish connection. Receiving end does not exist.',
    ])
      expect(
        await checkBackgroundBuild(async () => {
          throw new Error(message);
        }, 'new'),
      ).toBe('background-stale');
  });

  it('flags a page that outlived its extension', async () => {
    const ask = async () => {
      throw new Error('Extension context invalidated.');
    };
    expect(await checkBackgroundBuild(ask, 'new')).toBe('page-stale');
  });

  it('claims nothing on any other failure', async () => {
    const ask = async () => {
      throw new Error('boom');
    };
    expect(await checkBackgroundBuild(ask, 'new')).toBe('unknown');
  });
});
