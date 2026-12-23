import { beforeEach, describe, expect, test, vi } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { sendReminders } from '../src/reminders';
import { signSession } from '../src/session';
import type { Deps, Env } from '../src/types';

const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const publicKey = b64u(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey) as JsonWebKey).d!;
const vars = { ...env, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } as Env;

// 2026-12-23 13:00 UTC is 20:00 in Vietnam (tz = -420).
const EIGHT_PM = Date.UTC(2026, 11, 23, 13, 0);
let now = EIGHT_PM;
const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => now, uuid: () => 'x' };
const app = createApp(deps);
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';

const call = async (user: string | null, method: string, path: string, body?: unknown, e: Env = vars) =>
  app.request(path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(user ? { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, now)}` } : {}), 'Content-Type': 'application/json' } }, e);
const subscribe = (user: string, over: object = {}) => call(user, 'POST', '/me/reminder', { endpoint: ENDPOINT, minute: 1200, tz: -420, ...over });
const rows = async () => (await env.DB.prepare('SELECT endpoint, user_id, minute, tz, last_day FROM reminders ORDER BY endpoint').all()).results;
const card = (id: string, user: string) => env.DB.prepare(
  "INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, seq) VALUES (?, ?, 'd', 'w', 'w', '[\"n\"]', 1, 1)").bind(id, user).run();

let sent: { url: string; init: RequestInit }[];
let status = 201;
const send = vi.fn(async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response(null, { status }); });
const run = () => sendReminders(vars, now, send);

beforeEach(async () => {
  now = EIGHT_PM; sent = []; status = 201; send.mockClear();
  await env.DB.batch(['users', 'cards', 'review_states', 'review_logs', 'reminders', 'members'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.batch(['u1', 'u2'].map((id) => env.DB.prepare('INSERT INTO users (id, google_sub, email, created_at, seq) VALUES (?, ?, ?, 1, 1)').bind(id, id, `${id}@x.com`)));
  await card('c1', 'u1');
});

describe('cấu hình nhắc ôn (FR-14)', () => {
  test('khoá công khai chỉ có khi đã đặt đủ cặp khoá', async () => {
    expect(await (await call('u1', 'GET', '/me/reminder/key')).json()).toEqual({ key: publicKey });
    expect((await call('u1', 'GET', '/me/reminder/key', undefined, env)).status).toBe(404);
    expect((await call(null, 'GET', '/me/reminder/key')).status).toBe(401);
  });
  test('lưu, đổi giờ rồi tắt; mỗi thiết bị một dòng', async () => {
    expect((await subscribe('u1')).status).toBe(200);
    expect((await subscribe('u1', { minute: 420 })).status).toBe(200);
    expect(await rows()).toEqual([{ endpoint: ENDPOINT, user_id: 'u1', minute: 420, tz: -420, last_day: null }]);
    await call('u2', 'DELETE', '/me/reminder', { endpoint: ENDPOINT }); // not theirs
    expect(await rows()).toHaveLength(1);
    await call('u1', 'DELETE', '/me/reminder', { endpoint: ENDPOINT });
    expect(await rows()).toHaveLength(0);
  });
  test('từ chối địa chỉ ngoài dịch vụ đẩy, giờ lẻ và dữ liệu sai', async () => {
    for (const over of [{ endpoint: 'https://evil.example/x' }, { endpoint: 'http://fcm.googleapis.com/x' }, { endpoint: 'https://fcm.googleapis.com.evil.com/x' }, { endpoint: 'https://fcm.googleapis.com:8443/x' }, { endpoint: 'abc' },
      { minute: 1201 }, { minute: 1440 }, { minute: -15 }, { tz: 900 }, { tz: 1.5 }]) {
      expect((await subscribe('u1', over)).status, JSON.stringify(over)).toBe(400);
    }
    for (const endpoint of ['https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-pn1p.notify.windows.com/w/?token=a']) {
      expect((await subscribe('u1', { endpoint })).status, endpoint).toBe(200);
    }
  });
  test('tối đa 10 thiết bị mỗi người', async () => {
    for (let i = 0; i < 10; i++) expect((await subscribe('u1', { endpoint: `${ENDPOINT}${i}` })).status).toBe(200);
    expect((await subscribe('u1', { endpoint: `${ENDPOINT}x` })).status).toBe(400);
    expect((await subscribe('u1', { endpoint: `${ENDPOINT}0`, minute: 0 })).status).toBe(200);
  });
  test('xoá tài khoản thì xoá cấu hình', async () => {
    await subscribe('u1');
    await call('u1', 'DELETE', '/me');
    expect(await rows()).toHaveLength(0);
  });
});

describe('gửi theo lịch', () => {
  test('đúng giờ địa phương thì gửi một lần mỗi ngày, kèm chữ ký VAPID hợp lệ', async () => {
    await subscribe('u1');
    now = EIGHT_PM - 15 * 60_000; await run();
    expect(sent).toHaveLength(0);
    now = EIGHT_PM; await run();
    now = EIGHT_PM + 15 * 60_000; await run();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(ENDPOINT);
    expect(sent[0]!.init.method).toBe('POST');
    const headers = sent[0]!.init.headers as Record<string, string>;
    expect(headers.TTL).toBe('3600');
    const [, jwt, k] = headers.Authorization!.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(publicKey);
    const [head, claims, signature] = jwt!.split('.');
    expect(JSON.parse(new TextDecoder().decode(unb64u(claims!)))).toMatchObject({ aud: 'https://fcm.googleapis.com', exp: EIGHT_PM / 1000 + 12 * 3600 });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, unb64u(signature!), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
    now = EIGHT_PM + 86_400_000; await run();
    expect(sent).toHaveLength(2);
  });
  test('không còn thẻ đến hạn thì không gửi', async () => {
    await subscribe('u2');
    await run();
    expect(sent).toHaveLength(0);
  });
  test('người bị khoá không nhận; dịch vụ đẩy trả 410 thì xoá dòng; lỗi khác thì thử lại lượt sau', async () => {
    await subscribe('u1');
    await env.DB.prepare("INSERT INTO members (email, blocked, created_at) VALUES ('u1@x.com', 1, 1)").run();
    await run();
    expect(sent).toHaveLength(0);
    await env.DB.prepare('DELETE FROM members').run();
    status = 500; await run();
    expect((await rows())[0]).toMatchObject({ last_day: null });
    now = EIGHT_PM + 15 * 60_000; status = 410; await run();
    expect(await rows()).toHaveLength(0);
  });
  test('chưa đặt khoá thì không làm gì', async () => {
    await subscribe('u1');
    await sendReminders(env, now, send);
    expect(sent).toHaveLength(0);
  });
});

test('thẻ đã thuộc không tính vào số đến hạn, nên không nhắc', async () => {
  await env.DB.prepare("UPDATE cards SET tags = 'a, đã thuộc' WHERE id = 'c1'").run();
  await subscribe('u1');
  await run();
  expect(sent).toHaveLength(0);
});
