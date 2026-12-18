import * as z from 'zod/mini';
import type { ExistingMonitor } from './plan.ts';

/**
 * Minimal client of the Devhook Pulse MCP endpoint (Streamable HTTP, stateless JSON-RPC
 * `tools/call`), the same transport as .github/actions/pulse-maintenance. Errors carry the tool name
 * and a status or code only: never the key, headers or response bodies (a create_monitor answer for a
 * CRON monitor contains its ingest URL, which is a credential).
 */
export class PulseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PulseError';
  }
}

export interface PulseClient {
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
}

const RpcResponse = z.object({
  error: z.optional(z.object({ code: z.number() })),
  result: z.optional(
    z.object({
      isError: z.optional(z.boolean()),
      structuredContent: z.optional(z.unknown()),
      content: z.optional(z.array(z.object({ type: z.string(), text: z.optional(z.string()) }))),
    }),
  ),
});

/** The JSON-RPC message of a JSON or event-stream answer (the last `data:` line). */
export const rpcPayload = (body: string): unknown => {
  const lines = body.split(/\r?\n/).filter((l) => l.startsWith('data:'));
  const text = lines.length > 0 ? (lines.at(-1) ?? '').replace(/^data:\s*/, '') : body;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const toolData = (name: string, payload: unknown): unknown => {
  const parsed = RpcResponse.safeParse(payload);
  if (!parsed.success) throw new PulseError(`${name}: unreadable response`);
  const { error, result } = parsed.data;
  if (error) throw new PulseError(`${name}: JSON-RPC error ${error.code}`);
  if (!result) throw new PulseError(`${name}: empty result`);
  const text = result.content?.find((c) => c.type === 'text')?.text;
  let data: unknown = result.structuredContent;
  if (data === undefined && text !== undefined) {
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
  }
  if (result.isError) {
    const code = z.safeParse(z.object({ error: z.object({ code: z.string() }) }), data);
    throw new PulseError(`${name} refused (${code.success ? code.data.error.code : 'tool error'})`);
  }
  return data;
};

export const createPulseClient = (options: {
  readonly url: string;
  readonly apiKey: string;
  readonly fetch: typeof fetch;
}): PulseClient => {
  let id = 0;
  return {
    async callTool(name, args) {
      id += 1;
      let response: Response;
      try {
        response = await options.fetch(options.url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${options.apiKey}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'mcp-protocol-version': '2025-06-18',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id,
            method: 'tools/call',
            params: { name, arguments: args },
          }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        throw new PulseError(`${name}: Pulse unreachable`);
      }
      if (!response.ok) throw new PulseError(`${name}: HTTP ${response.status}`);
      return toolData(name, rpcPayload(await response.text()));
    },
  };
};

const ListPage = z.object({
  monitors: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      paused: z.boolean(),
      untrusted: z.object({ name: z.string() }),
    }),
  ),
  nextCursor: z.nullable(z.optional(z.string())),
});

/** Every monitor of one Pulse project, all pages. */
export const listProjectMonitors = async (
  client: PulseClient,
  project: string,
): Promise<ExistingMonitor[]> => {
  const monitors: ExistingMonitor[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const parsed = ListPage.safeParse(
      await client.callTool('list_monitors', { project, limit: 100, ...(cursor ? { cursor } : {}) }),
    );
    if (!parsed.success) throw new PulseError('list_monitors: unexpected shape');
    for (const m of parsed.data.monitors)
      monitors.push({ id: m.id, name: m.untrusted.name, type: m.type, paused: m.paused });
    cursor = parsed.data.nextCursor ?? undefined;
    if (!cursor) return monitors;
  }
  throw new PulseError('list_monitors: too many pages');
};

const Created = z.object({ monitor: z.object({ id: z.string() }) });

/** The created monitor's id. The rest of the answer (a CRON ingest URL, shown once) is dropped. */
export const createdMonitorId = (data: unknown): string => {
  const parsed = Created.safeParse(data);
  if (!parsed.success) throw new PulseError('create_monitor: no monitor id in the answer');
  return parsed.data.monitor.id;
};
