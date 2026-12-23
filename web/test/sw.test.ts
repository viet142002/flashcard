import { beforeEach, describe, expect, test, vi } from 'vitest';
import { swSource } from '../sw';

type Handler = (e: any) => void;
const handlers: Record<string, Handler> = {};
let store: Map<string, Map<string, string>>;
let network: (url: string) => Promise<string>;

const caches = {
  open: async (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return { addAll: async (reqs: { url: string }[]) => { for (const r of reqs) store.get(name)!.set(r.url, `cached ${r.url}`); } };
  },
  keys: async () => [...store.keys()],
  delete: async (name: string) => store.delete(name),
  match: async (path: string) => { for (const c of store.values()) if (c.has(path)) return c.get(path); return undefined; },
};
class FakeRequest { constructor(public url: string) {} }
const self = {
  location: { origin: 'https://app.test' }, skipWaiting: vi.fn(), clients: { claim: vi.fn() },
  addEventListener: (type: string, h: Handler) => { handlers[type] = h; },
};
const load = () => new Function('self', 'caches', 'fetch', 'Request', swSource(['/', '/assets/a.js'], 'v2'))(
  self, caches, (r: { url: string }) => network(r.url), FakeRequest);
const lifecycle = async (type: string) => { let done: Promise<unknown> = Promise.resolve(); handlers[type]!({ waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; };
const get = (url: string, mode = 'no-cors', method = 'GET') => {
  let reply: Promise<unknown> | undefined;
  handlers.fetch!({ request: { url, mode, method }, respondWith: (p: Promise<unknown>) => { reply = p; } });
  return reply;
};

beforeEach(async () => {
  store = new Map(); network = async (url) => `net ${url}`;
  load();
  await lifecycle('install');
});

describe('service worker', () => {
  test('cài đặt thì lưu sẵn toàn bộ phần vỏ', () => {
    expect([...store.get('shell-v2')!.keys()]).toEqual(['/', '/assets/a.js']);
  });
  test('kích hoạt thì xoá bản cũ, giữ cache không phải của mình', async () => {
    store.set('shell-v1', new Map()); store.set('other', new Map());
    await lifecycle('activate');
    expect([...store.keys()].sort()).toEqual(['other', 'shell-v2']);
  });
  test('mở trang: có mạng thì lấy bản mới, mất mạng thì dùng bản đã lưu', async () => {
    expect(await get('https://app.test/', 'navigate')).toBe('net https://app.test/');
    network = async () => { throw new TypeError('offline'); };
    expect(await get('https://app.test/?x=1', 'navigate')).toBe('cached /');
  });
  test('mạng treo quá 3 giây thì mở bản đã lưu', async () => {
    vi.useFakeTimers();
    network = () => new Promise(() => {});
    const reply = get('https://app.test/', 'navigate');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await reply).toBe('cached /');
    vi.useRealTimers();
  });
  test('file của app lấy từ cache', async () => {
    expect(await get('https://app.test/assets/a.js')).toBe('cached /assets/a.js');
  });
  test('không đụng API, trang khác nguồn, file lạ và yêu cầu ghi', () => {
    expect(get('https://api.test/sync/pull?since=0')).toBeUndefined();
    expect(get('https://app.test/khac.js')).toBeUndefined();
    expect(get('https://app.test/assets/a.js', 'no-cors', 'POST')).toBeUndefined();
  });
});
