// Run: deno test --config supabase/functions/deno.json supabase/functions/_shared/
import { allowedOrigin, jsonResponder, parseOrigins, supportRedirect } from './http.ts';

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

Deno.test('moz-extension://* accepts any Firefox install UUID, and nothing else', () => {
  const firefox = 'moz-extension://0f1e2d3c-4b5a-4968-8778-a1b2c3d4e5f6';
  const origins = parseOrigins('chrome-extension://abc, moz-extension://*');
  assertEquals(allowedOrigin(request(firefox), origins), firefox, 'Firefox install');
  assertEquals(allowedOrigin(request('chrome-extension://abc'), origins), 'chrome-extension://abc', 'Chrome');
  assertEquals(allowedOrigin(request('moz-extension://*'), origins), null, 'literal wildcard');
  assertEquals(allowedOrigin(request('moz-extension://not-a-uuid'), origins), null, 'malformed');
  assertEquals(allowedOrigin(request(`${firefox}.evil.example`), origins), null, 'suffix');
  assertEquals(allowedOrigin(request('chrome-extension://other'), origins), null, 'other Chrome id');
  // Without the wildcard entry, Firefox stays refused (fail closed).
  assertEquals(allowedOrigin(request(firefox), parseOrigins('chrome-extension://abc')), null, 'opt-in only');
});

Deno.test('a browser tab opening an ingest URL is sent to the support page (regression: 0.3.0/0.4.0 link)', () => {
  const get = new Request('https://functions.invalid/bug-report-ingest', { method: 'GET' });
  const res = supportRedirect(get, 'https://site.example');
  assertEquals(res?.status, 303, 'status');
  assertEquals(res?.headers.get('location'), 'https://site.example/support', 'location');
  assertEquals(res?.headers.get('cache-control'), 'no-store', 'no-store');
  const head = new Request('https://functions.invalid/bug-report-ingest', { method: 'HEAD' });
  assertEquals(supportRedirect(head, 'https://site.example/')?.status, 303, 'HEAD');
  const post = new Request('https://functions.invalid/bug-report-ingest', { method: 'POST', body: '{}' });
  assertEquals(supportRedirect(post, 'https://site.example'), null, 'POST is not a navigation');
  assertEquals(supportRedirect(get, undefined), null, 'unconfigured');
  assertEquals(supportRedirect(get, 'not a url'), null, 'malformed');
  assertEquals(supportRedirect(get, 'javascript:alert(1)'), null, 'non-http scheme');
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
