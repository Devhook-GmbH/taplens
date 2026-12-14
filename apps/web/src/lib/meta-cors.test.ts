import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { META_CORS_HEADERS, metaCorsMiddleware, metaCorsPlugin } from './meta-cors';

const response = () => {
  const headers = new Map<string, string>();
  return {
    headers,
    statusCode: 200,
    setHeader: (name: string, value: string) => headers.set(name, value),
    end: vi.fn(),
  };
};

describe('metagame catalogue CORS (/meta/*)', () => {
  it('production (_headers) sends exactly the headers the dev server adds', () => {
    const file = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
    const block = file.split(/\n(?=\S)/).find((rule) => rule.startsWith('/meta/*')) ?? '';
    for (const [name, value] of Object.entries(META_CORS_HEADERS))
      expect(block).toContain(`\n  ${name}: ${value}`);
  });

  it('adds the headers on /meta/* and answers a preflight with 204', () => {
    const next = vi.fn();
    const get = response();
    metaCorsMiddleware({ method: 'GET', url: '/meta/archetypes.json' }, get, next);
    expect(Object.fromEntries(get.headers)).toEqual(META_CORS_HEADERS);
    expect(next).toHaveBeenCalledTimes(1);

    const preflight = response();
    metaCorsMiddleware({ method: 'OPTIONS', url: '/meta/archetypes.json' }, preflight, next);
    expect(preflight.statusCode).toBe(204);
    expect(preflight.end).toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1); // a preflight never reaches the page handlers
  });

  it('leaves every other path alone', () => {
    const next = vi.fn();
    const page = response();
    metaCorsMiddleware({ method: 'GET', url: '/privacy' }, page, next);
    expect(page.headers.size).toBe(0);
    expect(next).toHaveBeenCalled();
  });

  it('registers on the dev server', () => {
    const use = vi.fn();
    metaCorsPlugin().configureServer({ middlewares: { use } });
    expect(use).toHaveBeenCalledWith(metaCorsMiddleware);
  });
});
