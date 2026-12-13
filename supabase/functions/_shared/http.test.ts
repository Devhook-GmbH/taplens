// Run: deno test --config supabase/functions/deno.json supabase/functions/_shared/
import { allowedOrigin, jsonResponder, parseOrigins } from './http.ts';

const assertEquals = (actual: unknown, expected: unknown, what: string): void => {
  if (actual !== expected) throw new Error(`${what}: expected ${String(expected)}, got ${String(actual)}`);
};

const request = (origin?: string): Request =>
  new Request('https://functions.invalid/fn', {
    method: 'OPTIONS',
    headers: origin === undefined ? {} : { origin },
  });

Deno.test('parseOrigins trims entries and drops blanks', () => {
  const origins = parseOrigins(' chrome-extension://abc , ,https://taplens.example ');
  assertEquals(origins.size, 2, 'size');
  assertEquals(origins.has('chrome-extension://abc'), true, 'extension origin');
  assertEquals(origins.has('https://taplens.example'), true, 'site origin');
  assertEquals(parseOrigins(undefined).size, 0, 'missing secret');
});

Deno.test('allowedOrigin never reflects an origin outside the allow-list', () => {
  const origins = parseOrigins('chrome-extension://abc');
  assertEquals(
    allowedOrigin(request('chrome-extension://abc'), origins),
    'chrome-extension://abc',
    'allowed',
  );
  assertEquals(allowedOrigin(request('https://evil.example'), origins), null, 'foreign');
  assertEquals(allowedOrigin(request(), origins), null, 'no origin');
});

Deno.test('an allowed preflight answers 204 with no body instead of throwing (regression)', async () => {
  const json = jsonResponder({ allowHeaders: 'content-type' });
  const res = json(204, null, 'chrome-extension://abc');
  assertEquals(res.status, 204, 'status');
  assertEquals(res.body, null, 'body stream');
  assertEquals(await res.text(), '', 'body text');
  assertEquals(res.headers.get('access-control-allow-origin'), 'chrome-extension://abc', 'acao');
  assertEquals(res.headers.get('vary'), 'origin', 'vary');
  assertEquals(res.headers.get('cache-control'), null, 'no cache-control by default');
});

Deno.test('JSON bodies, the null origin and the no-store option', async () => {
  const json = jsonResponder({ allowHeaders: 'authorization, apikey, content-type', noStore: true });
  const res = json(403, { error: 'origin_not_allowed' }, null);
  assertEquals(res.status, 403, 'status');
  assertEquals(await res.text(), '{"error":"origin_not_allowed"}', 'body');
  assertEquals(res.headers.get('access-control-allow-origin'), 'null', 'acao');
  assertEquals(
    res.headers.get('access-control-allow-headers'),
    'authorization, apikey, content-type',
    'acah',
  );
  assertEquals(res.headers.get('cache-control'), 'no-store', 'cache-control');
});
