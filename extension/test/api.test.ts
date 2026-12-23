import { describe, expect, test } from 'vitest';
import { createApi } from '../src/lib/api';

const calls: { url: string; init: RequestInit }[] = [];
const fake = (status: number, body: unknown = {}) => (async (url: string, init: RequestInit) => {
  calls.push({ url, init });
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}) as unknown as typeof fetch;
const make = (f: typeof fetch, token: string | null = 'tok') =>
  createApi({ baseUrl: 'https://api.test', getToken: async () => token, fetch: f });
const header = (i: number, name: string) => new Headers(calls[i].init.headers).get(name);

describe('createApi', () => {
  test('gửi Bearer token, ghép đúng URL, thân JSON', async () => {
    calls.length = 0;
    const api = make(fake(200, { lemma: 'bank' }));
    await api.lookup('bank', 'On the bank.');
    expect(calls[0].url).toBe('https://api.test/lookup');
    expect(header(0, 'Authorization')).toBe('Bearer tok');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ word: 'bank', sentence: 'On the bank.' });
    await api.lookupAi('bank', 's');
    expect(calls[1].url).toBe('https://api.test/lookup/ai');
    await api.push([{ table: 'decks', row: {} }]);
    expect(JSON.parse(calls[2].init.body as string)).toEqual({ changes: [{ table: 'decks', row: {} }] });
    await api.pull(7);
    expect(calls[3].url).toBe('https://api.test/sync/pull?since=7');
    await api.summary();
    expect(calls[4].url).toBe(`https://api.test/me/summary?tz=${new Date().getTimezoneOffset()}`);
  });
  test('login không gửi Authorization', async () => {
    calls.length = 0;
    await make(fake(200, { token: 't', user: { id: 'u', email: 'e' } })).login('idtok');
    expect(header(0, 'Authorization')).toBeNull();
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ idToken: 'idtok' });
  });
  test('đổi mã lỗi HTTP thành lỗi của extension', async () => {
    expect(await make(fake(401)).summary()).toEqual({ ok: false, error: 'auth' });
    expect(await make(fake(403)).login('x')).toEqual({ ok: false, error: 'auth' });
    expect(await make(fake(429)).lookupAi('a', 'b')).toEqual({ ok: false, error: 'limit' });
    expect(await make(fake(502)).lookupAi('a', 'b')).toEqual({ ok: false, error: 'server' });
    expect(await make(fake(500)).summary()).toEqual({ ok: false, error: 'server' });
  });
  test('lỗi mạng → offline; thân không phải JSON → server', async () => {
    const down = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    expect(await make(down).summary()).toEqual({ ok: false, error: 'offline' });
    expect(await make(fake(200, '<html>')).summary()).toEqual({ ok: false, error: 'server' });
  });
  test('thành công trả data', async () => {
    expect(await make(fake(200, { due: 1 })).summary()).toEqual({ ok: true, data: { due: 1 } });
  });
});
