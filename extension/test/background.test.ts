import { beforeEach, describe, expect, test } from 'vitest';
import { createBackground } from '../src/background';
import type { Api } from '../src/lib/api';
import type { Deck, Reply, SyncItem } from '../src/types';

let store: Record<string, unknown>;
let calls: string[];
let decksReply: Reply<{ decks: Deck[] }>;
let loginReply: Reply<{ token: string; user: { id: string; email: string } }>;
let lookupReply: Reply<unknown>;
let pushReply: Reply<unknown>;
let authUrl = '';
let clock = 0;
let wordsReply: Reply<{ words: unknown[] }>;
const idToken = (nonce: string) => `h.${Buffer.from(JSON.stringify({ nonce })).toString('base64url')}.s`;
const redirected = (nonce = 'nonce1') => `https://abc.chromiumapp.org/#id_token=${idToken(nonce)}`;
let authResult: () => Promise<string>;

const api = {
  login: async () => loginReply,
  lookup: async () => lookupReply,
  lookupAi: async () => lookupReply,
  summary: async () => lookupReply,
  push: async (c: SyncItem[]) => { calls.push(`push:${c.length}`); return pushReply; },
  words: async () => { calls.push('words'); return wordsReply; },
  markKnown: async (id: string, known: boolean) => { calls.push(`known:${id}:${known}`); return pushReply; },
  decks: async () => { calls.push('decks'); return decksReply; },
} as unknown as Api;
const make = () => createBackground({
  storage: { get: async (k) => store[k], set: async (o) => { Object.assign(store, o); }, remove: async (k) => { delete store[k]; } },
  api, launchAuth: async (url) => { authUrl = url; return authResult(); },
  redirectUri: 'https://abc.chromiumapp.org/', clientId: 'cid', newNonce: () => 'nonce1', now: () => clock,
});

beforeEach(() => {
  clock = 1000; wordsReply = { ok: true, data: { words: [{ id: 'a', word: 'bank', lemma: 'bank', meaning: 'n' }] } };
  store = {}; calls = []; decksReply = { ok: true, data: { decks: [] } };
  loginReply = { ok: true, data: { token: 'T', user: { id: 'u1', email: 'a@x.com' } } };
  lookupReply = { ok: true, data: { x: 1 } };
  pushReply = { ok: true, data: { seq: 1, applied: 2, ignored: 0 } };
  authResult = async () => redirected();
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
    authResult = async () => redirected('nonce-cua-lan-khac');
    expect(await bg({ type: 'signIn' })).toEqual({ ok: false, error: 'auth' });
    authResult = async () => redirected();
    loginReply = { ok: false, error: 'auth' };
    expect(await bg({ type: 'signIn' })).toEqual({ ok: false, error: 'auth' });
    expect(store.token).toBeUndefined();
  });
  test('signOut xoá token và email', async () => {
    const bg = make();
    await bg({ type: 'signIn' });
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
  test('lấy từ GET /decks, bộ mặc định đứng đầu, còn lại theo tên', async () => {
    decksReply = { ok: true, data: { decks: [{ id: 'c', name: 'Công việc', is_default: 0 }, { id: 'a', name: 'Chung', is_default: 1 }, { id: 'b', name: 'Báo', is_default: 0 }] } };
    const reply = await make()({ type: 'decks' });
    expect((reply as { data: { name: string }[] }).data.map((d) => d.name)).toEqual(['Chung', 'Báo', 'Công việc']);
    expect(calls).toEqual(['decks']);
  });
  test('lỗi mạng trả nguyên lỗi', async () => {
    decksReply = { ok: false, error: 'offline' };
    expect(await make()({ type: 'decks' })).toEqual({ ok: false, error: 'offline' });
  });
});

describe('danh sách từ để tô (FR-29)', () => {
  const HOUR = 3_600_000;
  const words = () => (store.words as { list: { id: string }[] }).list.map((x) => x.id);
  const row = (id: string, over = {}) => ({ table: 'cards' as const, row: { id, word: `${id}s`, lemma: id, meaning_vi: '["một","hai"]', meaning_source: 'dict', deleted_at: null, ...over } });

  test('tải một lần, trong 6 giờ không tải lại; gọi đồng thời chỉ một request; chưa đăng nhập thì thôi', async () => {
    const bg = make();
    await bg({ type: 'words' });
    expect(calls).toEqual([]);
    store.token = 'T';
    await Promise.all([bg({ type: 'words' }), bg({ type: 'words' })]);
    clock += 5 * HOUR; await bg({ type: 'words' });
    expect(calls).toEqual(['words']);
    clock += 2 * HOUR; await bg({ type: 'words' });
    expect(calls).toEqual(['words', 'words']);
    expect(words()).toEqual(['a']);
  });
  test('tải lỗi thì giữ danh sách cũ', async () => {
    store = { token: 'T', words: { at: -7 * HOUR, list: [{ id: 'old' }] } };
    wordsReply = { ok: false, error: 'offline' };
    await make()({ type: 'words' });
    expect(words()).toEqual(['old']);
  });
  test('thẻ vừa lưu có ngay; hoàn tác thì mất; bộ có sẵn và lưu lỗi không vào', async () => {
    store = { token: 'T', words: { at: 0, list: [{ id: 'a' }] } };
    const bg = make();
    await bg({ type: 'save', changes: [row('b')] });
    expect((store.words as { list: unknown[] }).list[0]).toEqual({ id: 'b', word: 'bs', lemma: 'b', meaning: 'một' });
    await bg({ type: 'save', changes: [row('b', { deleted_at: 5 })] });
    await bg({ type: 'save', changes: [row('c', { meaning_source: 'bo-san' })] });
    pushReply = { ok: false, error: 'offline' };
    await bg({ type: 'save', changes: [row('d')] });
    expect(words()).toEqual(['a']);
  });
  test('đăng xuất hoặc đăng nhập lại thì bỏ danh sách cũ', async () => {
    store = { token: 'T', words: { at: 0, list: [] } };
    await make()({ type: 'signOut' });
    expect(store.words).toBeUndefined();
    store.words = { at: 0, list: [] };
    await make()({ type: 'signIn' });
    expect(store.words).toBeUndefined();
  });
});

describe('đánh dấu đã thuộc (FR-32)', () => {
  const word = { id: 'a', word: 'bank', lemma: 'bank', meaning: 'n' };
  const list = () => (store.words as { list: { id: string }[] }).list.map((w) => w.id);
  test('gỡ khỏi danh sách tô; hoàn tác thì trả lại; lỗi thì giữ nguyên', async () => {
    store = { token: 'T', words: { at: 0, list: [word] } };
    const bg = make();
    expect((await bg({ type: 'known', word, known: true })).ok).toBe(true);
    expect(list()).toEqual([]);
    await bg({ type: 'known', word, known: false });
    expect(list()).toEqual(['a']);
    pushReply = { ok: false, error: 'offline' };
    expect(await bg({ type: 'known', word, known: true })).toEqual({ ok: false, error: 'offline' });
    expect(list()).toEqual(['a']);
    expect(calls).toEqual(['known:a:true', 'known:a:false', 'known:a:true']);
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
