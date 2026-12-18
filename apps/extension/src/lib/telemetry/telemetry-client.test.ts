import { describe, expect, it, vi } from 'vitest';
import { TelemetryClient } from './telemetry-client';

const event = {
  schemaVersion: 1,
  isoWeek: '2026-W50',
  format: 'modern',
  playerArchetypeId: 'modern-burn',
  opponentArchetypeId: 'modern-amulet-titan',
  gameNumber: 2,
  onThePlay: true,
  sideIn: [{ name: 'Path to Exile', count: 2 }],
  sideOut: [{ name: 'Lava Spike', count: 2 }],
  result: 'loss',
};

const client = (overrides: { consent?: boolean | Error; fetch?: typeof fetch; timeoutMs?: number } = {}) => {
  const fetchMock = overrides.fetch ?? vi.fn(async () => new Response('{}', { status: 202 }));
  return {
    fetchMock,
    telemetry: new TelemetryClient({
      endpoint: 'https://api.example.test/telemetry-ingest',
      hasConsent: async () => {
        if (overrides.consent instanceof Error) throw overrides.consent;
        return overrides.consent ?? true;
      },
      fetch: fetchMock as typeof fetch,
      ...(overrides.timeoutMs === undefined ? {} : { timeoutMs: overrides.timeoutMs }),
    }),
  };
};

describe('TelemetryClient', () => {
  it('sends valid anonymous events without credentials', async () => {
    const { telemetry, fetchMock } = client();
    await expect(telemetry.send([event])).resolves.toEqual({ status: 'sent', accepted: 1 });
    const [url, init] = vi.mocked(fetchMock).mock.calls[0] ?? [];
    expect(url).toBe('https://api.example.test/telemetry-ingest');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit' });
    expect(JSON.parse(String(init?.body))).toEqual([event]);
  });

  it('never sends a device-only archetype ("Other", a custom deck name), whoever built the event', async () => {
    for (const local of ['other', 'custom:modern:abc123'])
      for (const side of ['playerArchetypeId', 'opponentArchetypeId']) {
        const { telemetry, fetchMock } = client();
        await expect(telemetry.send([event, { ...event, [side]: local }])).resolves.toEqual({
          status: 'rejected',
          reason: 'invalid-event',
        });
        expect(fetchMock).not.toHaveBeenCalled();
      }
  });

  it('makes NO network call without explicit consent (opt-in)', async () => {
    const { telemetry, fetchMock } = client({ consent: false });
    await expect(telemetry.send([event])).resolves.toEqual({ status: 'skipped', reason: 'no-consent' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed (no network) when the preference cannot be read', async () => {
    const { telemetry, fetchMock } = client({ consent: new Error('storage unavailable') });
    await expect(telemetry.send([event])).resolves.toEqual({ status: 'skipped', reason: 'no-consent' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('treats anything but an explicit true as no consent', async () => {
    const fetchMock = vi.fn();
    const telemetry = new TelemetryClient({
      endpoint: 'https://api.example.test/t',
      hasConsent: async () => 'yes' as unknown as boolean,
      fetch: fetchMock as typeof fetch,
    });
    await expect(telemetry.send([event])).resolves.toEqual({ status: 'skipped', reason: 'no-consent' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('skips empty batches', async () => {
    const { telemetry, fetchMock } = client();
    await expect(telemetry.send([])).resolves.toEqual({ status: 'skipped', reason: 'empty' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['identifying field', { ...event, username: 'mario' }],
    ['corrupted value', { ...event, gameNumber: 1 }],
  ])('rejects events with a %s before any network call', async (_label, bad) => {
    const { telemetry, fetchMock } = client();
    await expect(telemetry.send([bad])).resolves.toEqual({ status: 'rejected', reason: 'invalid-event' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects oversized batches', async () => {
    const { telemetry } = client();
    await expect(telemetry.send(Array.from({ length: 11 }, () => event))).resolves.toMatchObject({
      status: 'rejected',
    });
  });

  it('reports network errors without throwing', async () => {
    const { telemetry } = client({ fetch: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) });
    await expect(telemetry.send([event])).resolves.toEqual({ status: 'failed', reason: 'network' });
  });

  it('reports timeouts', async () => {
    const { telemetry } = client({
      fetch: vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
      timeoutMs: 1,
    });
    await expect(telemetry.send([event])).resolves.toEqual({ status: 'failed', reason: 'timeout' });
  });

  it.each([429, 500, 503])('reports HTTP %i', async (status) => {
    const { telemetry } = client({ fetch: vi.fn(async () => new Response('', { status })) });
    await expect(telemetry.send([event])).resolves.toEqual({
      status: 'failed',
      reason: 'http',
      httpStatus: status,
    });
  });

  it('uses the global fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 202 }));
    const telemetry = new TelemetryClient({
      endpoint: 'https://api.example.test/t',
      hasConsent: async () => true,
    });
    await expect(telemetry.send([event])).resolves.toMatchObject({ status: 'sent' });
    spy.mockRestore();
  });
});
