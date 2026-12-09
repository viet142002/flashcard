import { beforeEach, describe, expect, test } from 'vitest';
import { createBackground } from '../src/background';
import type { Api } from '../src/lib/api';
import type { Reply, SyncItem } from '../src/types';

let store: Record<string, unknown>;
let calls: string[];
let pulls: { since: number; reply: Reply<{ seq: number; items: SyncItem[]; more: boolean }> }[];
let loginReply: Reply<{ token: string; user: { id: string; email: string } }>;
let lookupReply: Reply<unknown>;
let pushReply: Reply<unknown>;
let authUrl = '';
let authResult: () => Promise<string>;

const api = {
  login: async () => loginReply,
  lookup: async () => lookupReply,
  lookupAi: async () => lookupReply,
  summary: async () => lookupReply,
  push: async (c: SyncItem[]) => { calls.push(`push:${c.length}`); return pushReply; },
  pull: async (since: number) => { calls.push(`pull:${since}`); return pulls.shift()!.reply; },
} as unknown as Api;
const make = () => createBackground({
  storage: { get: async (k) => store[k], set: async (o) => { Object.assign(store, o); }, remove: async (k) => { delete store[k]; } },
  api, launchAuth: async (url) => { authUrl = url; return authResult(); },
  redirectUri: 'https://abc.chromiumapp.org/', clientId: 'cid', newNonce: () => 'nonce1',
});
const deck = (id: string, name: string, seq: number, extra: object = {}): SyncItem => ({ table: 'decks', row: { id, name, is_default: 0, seq, updated_at: 1, deleted_at: null, ...extra } });

beforeEach(() => {
  store = {}; calls = []; pulls = [];
  loginReply = { ok: true, data: { token: 'T', user: { id: 'u1', email: 'a@x.com' } } };
  lookupReply = { ok: true, data: { x: 1 } };
  pushReply = { ok: true, data: { seq: 1, applied: 2, ignored: 0 } };
  authResult = async () => 'https://abc.chromiumapp.org/#id_token=IDT';
});

describe('đăng nhập', () => {
  test('thành công: mở đúng URL Google, lưu token, session báo đã đăng nhập', async () => {
    const bg = make();
    expect(await bg({ type: 'signIn' })).toEqual({ ok: true, data: { email: 'a@x.com' } });
    expect(authUrl).toContain('client_id=cid');
    expect(authUrl).toContain('nonce=nonce1');
    expect(store.token).toBe('T');
    expect(await bg({ type: 'session' })).toEqual({ ok: true, data: { signedIn: true, email: 'a@x.com' } });
  });
  test('huỷ cửa sổ Google, Google trả lỗi, hoặc API từ chối: không lưu gì', async () => {
    const bg = make();
    authResult = async () => { throw new Error('The user did not approve access.'); };
    expect(await bg({ type: 'signIn' })).toEqual({ ok: false, error: 'auth' });
    authResult = async () => 'https://abc.chromiumapp.org/#error=access_denied';
    expect(await bg({ type: 'signIn' })).toEqual({ ok: false, error: 'auth' });
    authResult = async () => 'https://abc.chromiumapp.org/#id_token=IDT';
    loginReply = { ok: false, error: 'auth' };
    expect(await bg({ type: 'signIn' })).toEqual({ ok: false, error: 'auth' });
    expect(store.token).toBeUndefined();
  });
  test('signOut xoá token và bộ nhớ đệm bộ thẻ', async () => {
    const bg = make();
    await bg({ type: 'signIn' });
    store.decks = [1]; store.deckSeq = 5;
    await bg({ type: 'signOut' });
    expect(store).toEqual({});
    expect(await bg({ type: 'session' })).toEqual({ ok: true, data: { signedIn: false } });
  });
  test('API trả auth giữa chừng thì xoá token', async () => {
    const bg = make();
    await bg({ type: 'signIn' });
    lookupReply = { ok: false, error: 'auth' };
    expect(await bg({ type: 'lookup', word: 'a', sentence: 'b' })).toEqual({ ok: false, error: 'auth' });
    expect(await bg({ type: 'session' })).toEqual({ ok: true, data: { signedIn: false } });
  });
});

describe('bộ thẻ', () => {
  test('lần đầu pull từ 0, lần sau từ mốc đã lưu; chỉ giữ bộ chưa xoá, bộ mặc định đứng đầu', async () => {
    const bg = make();
    pulls = [{ since: 0, reply: { ok: true, data: { seq: 4, more: false, items: [
      deck('b', 'Báo', 2), deck('a', 'Chung', 1, { is_default: 1 }), { table: 'cards', row: { id: 'c1' } }, deck('z', 'Cũ', 3, { deleted_at: 9 }) ] } } }];
    const first = await bg({ type: 'decks' });
    expect(first).toEqual({ ok: true, data: [{ id: 'a', name: 'Chung', is_default: 1 }, { id: 'b', name: 'Báo', is_default: 0 }] });
    pulls = [{ since: 4, reply: { ok: true, data: { seq: 6, more: false, items: [deck('b', 'Đọc báo', 5), deck('x', 'Tạm', 4), deck('x', 'Tạm', 6, { deleted_at: 9 })] } } }];
    const second = await bg({ type: 'decks' });
    expect(calls).toEqual(['pull:0', 'pull:4']);
    expect((second as { data: { name: string }[] }).data.map((d) => d.name)).toEqual(['Chung', 'Đọc báo']);
  });
  test('đọc hết các trang khi more = true', async () => {
    const bg = make();
    pulls = [
      { since: 0, reply: { ok: true, data: { seq: 2, more: true, items: [deck('a', 'A', 1, { is_default: 1 })] } } },
      { since: 2, reply: { ok: true, data: { seq: 3, more: false, items: [deck('b', 'B', 3)] } } },
    ];
    expect(((await bg({ type: 'decks' })) as { data: unknown[] }).data).toHaveLength(2);
    expect(calls).toEqual(['pull:0', 'pull:2']);
  });
  test('pull lỗi mạng: trả lỗi và không đổi mốc', async () => {
    const bg = make();
    store.deckSeq = 3;
    pulls = [{ since: 3, reply: { ok: false, error: 'offline' } }];
    expect(await bg({ type: 'decks' })).toEqual({ ok: false, error: 'offline' });
    expect(store.deckSeq).toBe(3);
  });
});

describe('lưu và tin nhắn lạ', () => {
  test('save chuyển nguyên lô cho API; lỗi offline trả nguyên', async () => {
    const bg = make();
    const changes: SyncItem[] = [{ table: 'cards', row: {} }, { table: 'review_states', row: {} }];
    expect(await bg({ type: 'save', changes })).toEqual(pushReply);
    expect(calls).toEqual(['push:2']);
    pushReply = { ok: false, error: 'offline' };
    expect(await bg({ type: 'save', changes })).toEqual({ ok: false, error: 'offline' });
  });
  test('tin nhắn lạ trả server, không ném', async () => {
    const bg = make();
    expect(await bg({ type: 'nope' } as never)).toEqual({ ok: false, error: 'server' });
    expect(await bg(null as never)).toEqual({ ok: false, error: 'server' });
  });
});
