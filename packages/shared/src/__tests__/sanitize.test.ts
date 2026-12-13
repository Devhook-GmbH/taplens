import { describe, expect, it } from 'vitest';
import { redactText } from '../domain/sanitize.ts';

describe('redactText', () => {
  it('removes PII and secrets from free text', () => {
    const input =
      'user mario.rossi@example.com @mario_r from 192.168.1.20 hit https://endstep.cc/game/42?token=abc#x ' +
      'with eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl and ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const out = redactText(input);
    expect(out).not.toMatch(/mario|192\.168|token=|eyJ|ABCDEFGHIJKLMNOP/);
    expect(out).toContain('[email]');
    expect(out).toContain('[user]');
    expect(out).toContain('[ip]');
    expect(out).toContain('https://endstep.cc/game/42');
    expect(out).toContain('[token]');
  });

  it('truncates long messages', () => {
    expect(redactText('x '.repeat(400), 20)).toHaveLength(20);
  });
});
