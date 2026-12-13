import { describe, expect, it } from 'vitest';
import { GAME_SELECTORS, isGameContractMapped } from '../endstep/contract.ts';

describe('endstep contract', () => {
  it('is unmapped until selectors are verified against a live session', () => {
    expect(isGameContractMapped(GAME_SELECTORS)).toBe(false);
  });

  it('is mapped when every selector is defined', () => {
    expect(
      isGameContractMapped({
        board: 'a',
        opponentName: 'b',
        opponentCardZones: 'c',
        gameLog: 'd',
        turnIndicator: 'e',
      }),
    ).toBe(true);
  });
});
