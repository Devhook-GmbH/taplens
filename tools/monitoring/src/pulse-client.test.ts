import { describe, expect, it, vi } from 'vitest';
import {
  createdMonitorId,
  createPulseClient,
  listProjectMonitors,
  type PulseClient,
  PulseError,
  rpcPayload,
} from './pulse-client.ts';

const KEY = 'dp_live_secret_value_never_logged';
const answer = (data: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    result: { content: [{ type: 'text', text: JSON.stringify(data) }], ...extra },
  });

const clientWith = (respond: () => Promise<Response>) => {
  const fetch = vi.fn(respond);
  return { fetch, client: createPulseClient({ url: 'https://pulse.example/api/mcp', apiKey: KEY, fetch }) };
};

describe('createPulseClient', () => {
  it('posts a JSON-RPC tools/call with the bearer key and returns the tool data', async () => {
    const { fetch, client } = clientWith(async () => new Response(answer({ ok: 1 })));
    await expect(client.callTool('list_monitors', { project: 'p' })).resolves.toEqual({ ok: 1 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://pulse.example/api/mcp');
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(String(init.body))).toMatchObject({
      method: 'tools/call',
      params: { name: 'list_monitors', arguments: { project: 'p' } },
    });
  });

  it('reads an event-stream answer and prefers structuredContent', async () => {
    const body = `event: message\ndata: ${JSON.stringify({ result: { structuredContent: { a: 1 }, content: [] } })}\n\n`;
    const { client } = clientWith(async () => new Response(body));
    await expect(client.callTool('t', {})).resolves.toEqual({ a: 1 });
    expect(rpcPayload('not json')).toBeUndefined();
  });

  it.each([
    ['HTTP errors', async () => new Response('{"secret":"body"}', { status: 403 }), 't: HTTP 403'],
    ['network failures', async () => Promise.reject(new Error(KEY)), 't: Pulse unreachable'],
    [
      'JSON-RPC errors',
      async () => new Response('{"error":{"code":-32601,"message":"x"}}'),
      't: JSON-RPC error -32601',
    ],
    [
      'tool refusals',
      async () => new Response(answer({ error: { code: 'NOT_FOUND' } }, { isError: true })),
      't refused (NOT_FOUND)',
    ],
    [
      'tool refusals without a code',
      async () => new Response(answer('x', { isError: true })),
      't refused (tool error)',
    ],
    ['unreadable answers', async () => new Response('<html>'), 't: unreadable response'],
    ['empty results', async () => new Response('{"jsonrpc":"2.0","id":1}'), 't: empty result'],
  ])('turns %s into a PulseError without key or body', async (_case, respond, message) => {
    const { client } = clientWith(respond);
    const error = await client.callTool('t', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PulseError);
    expect((error as Error).message).toBe(message);
    expect((error as Error).message).not.toContain(KEY);
  });

  it('tolerates a text content that is not JSON', async () => {
    const body = JSON.stringify({ result: { content: [{ type: 'text', text: 'plain' }] } });
    const { client } = clientWith(async () => new Response(body));
    await expect(client.callTool('t', {})).resolves.toBeUndefined();
  });
});

describe('listProjectMonitors', () => {
  const page = (names: string[], nextCursor: string | null) => ({
    monitors: names.map((name, i) => ({
      id: `${name}-${i}`,
      type: 'HTTP',
      paused: false,
      untrusted: { name },
    })),
    nextCursor,
  });

  it('follows every page', async () => {
    const callTool = vi
      .fn<PulseClient['callTool']>()
      .mockResolvedValueOnce(page(['a'], 'cur'))
      .mockResolvedValueOnce(page(['b'], null));
    expect((await listProjectMonitors({ callTool }, 'taplens')).map((m) => m.name)).toEqual(['a', 'b']);
    expect(callTool.mock.calls[1]?.[1]).toEqual({ project: 'taplens', limit: 100, cursor: 'cur' });
  });

  it('rejects an unexpected shape and an endless cursor', async () => {
    await expect(listProjectMonitors({ callTool: async () => ({ items: [] }) }, 'p')).rejects.toThrow(
      'list_monitors: unexpected shape',
    );
    await expect(listProjectMonitors({ callTool: async () => page([], 'again') }, 'p')).rejects.toThrow(
      'list_monitors: too many pages',
    );
  });
});

describe('createdMonitorId', () => {
  it('keeps the id and nothing else (the CRON ingest URL is dropped)', () => {
    expect(
      createdMonitorId({ created: true, monitor: { id: 'm1' }, heartbeatUrl: 'https://x/cron/tok' }),
    ).toBe('m1');
    expect(() => createdMonitorId({ created: true })).toThrow('create_monitor: no monitor id in the answer');
  });
});
