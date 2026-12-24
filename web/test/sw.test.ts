import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Db } from '../src/lib/db';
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
  test('trang Giới thiệu không bị thay bằng vỏ app khi mất mạng', () => {
    expect(get('https://app.test/about/', 'navigate')).toBeUndefined();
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

describe('thông báo nhắc ôn (FR-14)', () => {
  const shown: [string, { body: string; tag: string }][] = [];
  Object.assign(self, { registration: { showNotification: async (t: string, o: { body: string; tag: string }) => { shown.push([t, o]); } } });
  const push = async () => { let done: Promise<unknown> = Promise.resolve(); handlers.push!({ waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; return shown.at(-1)!; };
  const card = (id: string, deleted: number | null = null) => ({ id, deck_id: 'd', deleted_at: deleted, updated_at: 1 });

  test('đếm thẻ ôn đến hạn và thẻ mới còn lại hôm nay từ dữ liệu trên máy', async () => {
    load();
    expect((await push())[1].body).toBe('Mở app để ôn từ.'); // chưa có dữ liệu
    const db = new Db();
    const now = Date.now();
    await db.cards.bulkPut([card('due'), card('later'), card('gone', 1), card('new1'), card('new2'), card('new3')] as never);
    await db.reviewStates.bulkPut([{ card_id: 'due', reps: 1, due_at: now - 1000 }, { card_id: 'later', reps: 1, due_at: now + 3 * 86_400_000 }, { card_id: 'gone', reps: 1, due_at: 0 }] as never);
    await db.meta.put({ key: 'newPerDay', value: 3 });
    await db.reviewLogs.put({ id: 'l', card_id: 'later', reviewed_at: now } as never); // one of today's three is used
    db.close();
    const [title, options] = await push();
    expect(title).toBe('Đến giờ ôn từ');
    expect(options).toMatchObject({ body: '3 thẻ đến hạn', tag: 'review' });
  });
});

describe('nhắc ôn bỏ thẻ đã thuộc (FR-32)', () => {
  test('không đếm thẻ có tag đã thuộc', async () => {
    const shown: string[] = [];
    Object.assign(self, { registration: { showNotification: async (_: string, o: { body: string }) => { shown.push(o.body); } } });
    load();
    const db = new Db();
    await db.cards.clear(); await db.reviewStates.clear(); await db.reviewLogs.clear(); await db.meta.clear();
    await db.cards.bulkPut([{ id: 'a', deleted_at: null, tags: 'đã thuộc' }, { id: 'b', deleted_at: null, tags: '' }] as never);
    db.close();
    let done: Promise<unknown> = Promise.resolve();
    handlers.push!({ waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
    expect(shown).toEqual(['1 thẻ đến hạn']);
  });
});
