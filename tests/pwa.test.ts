import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { serviceWorkerSource } from '../tools/service-worker';
import { readFileSync } from 'node:fs';

it('allows data URIs only in the image CSP directive', () => {
  const html = readFileSync('index.html', 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1];
  const directives = csp.split(';').map(s => s.trim());
  expect(directives.filter(s => s.includes('data:'))).toEqual(["img-src 'self' blob: data:"]);
});
describe('offline worker', () => {
  it('precaches sub-path assets, keeps old version until explicit tap, clears only its own old caches, falls back offline', async () => {
    const listeners = new Map<string, (event: Record<string, unknown>) => void>(),
      files = new Map<string, string>(),
      base = 'https://example.test/study/';
    const cache = {
      addAll: vi.fn(async (urls: string[]) => {
        for (const url of urls) files.set(url, url.endsWith('index.html') ? 'SHELL' : 'ASSET');
      }),
      match: vi.fn(async (req: string | {
        url: string;
      }) => files.get(typeof req === 'string' ? req : req.url))
    };
    const skipWaiting = vi.fn(),
      claim = vi.fn(),
      remove = vi.fn(),
      network = vi.fn(() => Promise.reject(new Error('offline')));
    runInNewContext(serviceWorkerSource('gatinha-new', ['./index.html', './assets/main.js']), {
      self: {
        registration: {
          scope: base
        },
        addEventListener: (name: string, fn: (event: Record<string, unknown>) => void) => listeners.set(name, fn),
        skipWaiting,
        clients: {
          claim
        }
      },
      URL,
      caches: {
        open: async () => cache,
        keys: async () => ['gatinha-old', 'gatinha-new', 'other-app'],
        delete: remove
      },
      fetch: network
    });
    let done: Promise<unknown> = Promise.resolve();
    listeners.get('install')!({
      waitUntil: (p: Promise<unknown>) => done = p
    });
    await done;
    expect(cache.addAll).toHaveBeenCalledWith([base + 'index.html', base + 'assets/main.js']);
    expect(skipWaiting).not.toHaveBeenCalled();
    listeners.get('message')!({
      data: 'SKIP_WAITING'
    });
    expect(skipWaiting).toHaveBeenCalledOnce();
    listeners.get('activate')!({
      waitUntil: (p: Promise<unknown>) => done = p
    });
    await done;
    expect(remove).toHaveBeenCalledExactlyOnceWith('gatinha-old');
    expect(claim).toHaveBeenCalledOnce();
    listeners.get('fetch')!({
      request: {
        url: base + 'nested/route',
        method: 'GET',
        mode: 'navigate'
      },
      respondWith: (p: Promise<unknown>) => done = p
    });
    expect(await done).toBe('SHELL');
    listeners.get('fetch')!({
      request: {
        url: base + 'assets/main.js',
        method: 'GET',
        mode: 'cors'
      },
      respondWith: (p: Promise<unknown>) => done = p
    });
    expect(await done).toBe('ASSET');
    expect(network).not.toHaveBeenCalled();
    const respondWith = vi.fn();
    listeners.get('fetch')!({
      request: {
        url: 'https://external.test/',
        method: 'GET'
      },
      respondWith
    });
    expect(respondWith).not.toHaveBeenCalled();
  });
});
