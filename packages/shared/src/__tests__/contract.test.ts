import { describe, expect, it } from 'vitest';
import { GAME_SELECTORS, isGameContractMapped, PROTOCOL_CONTRACT } from '../endstep/contract.ts';

describe('endstep contract', () => {
  it('is mapped with semantic hooks only (data-*/role attributes, no CSS classes)', () => {
    expect(isGameContractMapped(GAME_SELECTORS)).toBe(true);
    for (const selector of Object.values(GAME_SELECTORS))
      expect(selector).toMatch(/^(\[[\w-]+(="[^"]*")?\])+$/);
  });

  it('is unmapped as soon as one hook is missing', () => {
    expect(isGameContractMapped({ ...GAME_SELECTORS, ownBoard: null })).toBe(false);
    expect(isGameContractMapped({ gameRoot: '', ownBoard: 'x', spectatorRoot: 'x' })).toBe(false);
    expect(isGameContractMapped({ ...GAME_SELECTORS, spectatorRoot: null })).toBe(false);
  });

  it('reads only public zones and pins one protocol version', () => {
    expect(PROTOCOL_CONTRACT.publicZones).not.toContain('Hand');
    expect(PROTOCOL_CONTRACT.publicZones).not.toContain('Library');
    expect(PROTOCOL_CONTRACT.supportedVersion).toBe(1);
  });
});
