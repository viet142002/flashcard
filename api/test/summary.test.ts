import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps, Env } from '../src/types';

const NOW = Date.UTC(2026, 11, 9, 12);
const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => NOW, uuid: () => 'x' };
const app = createApp(deps);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const summary = async (user = 'u-a', query = '') => {
  const res = await app.request(`/me/summary${query}`, { headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, NOW)}` } }, env);
  return { status: res.status, body: await res.json<{ due: number; aiRemaining: number; aiLimit: number; recent: { id: string; word: string; meaning_vi: string; updated_at: number }[] }>() };
};
const addCard = (n: number, user: string, updatedAt: number, deleted: number | null = null, dueAt: number | null = NOW - 1, reps = 1) => [
  env.DB.prepare('INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, deleted_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)')
    .bind(id(n), user, id(1), `w${n}`, `w${n}`, '["m"]', updatedAt, deleted),
  ...(dueAt === null ? [] : [env.DB.prepare('INSERT INTO review_states (card_id, user_id, due_at, reps, updated_at, seq) VALUES (?, ?, ?, ?, 1, 1)').bind(id(n), user, dueAt, reps)]),
];

beforeEach(async () => {
  await env.DB.batch(['users', 'cards', 'review_states', 'review_logs', 'ai_usage'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u-a', 'u-a', 'u-a@x.com', 0)").run();
});

test('người dùng mới: không có gì', async () => {
  expect(await summary()).toEqual({ status: 200, body: { due: 0, aiRemaining: 50, aiLimit: 50, recent: [] } });
});

test('due chỉ đếm thẻ của mình, chưa xoá, đến hạn; aiRemaining theo ngày UTC', async () => {
  await env.DB.batch([
    ...addCard(1, 'u-a', 10), ...addCard(2, 'u-a', 20, null, NOW), ...addCard(3, 'u-a', 30, null, NOW + 86_400_000),
    ...addCard(4, 'u-a', 40, 99), ...addCard(5, 'u-b', 50),
    env.DB.prepare("INSERT INTO ai_usage VALUES ('u-a', '2026-12-09', 7), ('u-a', '2026-12-08', 40)"),
  ]);
  const { body } = await summary();
  expect(body.due).toBe(2);
  expect(body.aiRemaining).toBe(43);
});

const HOUR = 3_600_000;
const addLog = (n: number, card: number, at: number, user = 'u-a') =>
  env.DB.prepare('INSERT INTO review_logs (id, user_id, card_id, rating, mode, reviewed_at, seq) VALUES (?, ?, ?, 3, ?, ?, 1)').bind(id(1000 + n), user, id(card), 'flip', at);

test('due như web: thẻ mới tối đa 20 mỗi ngày, trừ số thẻ đã học lần đầu hôm nay', async () => {
  await env.DB.batch([
    ...Array.from({ length: 25 }, (_, i) => addCard(i + 1, 'u-a', i, null, null)).flat(),
    ...addCard(31, 'u-a', 1, null, NOW + 960 * HOUR), ...addCard(32, 'u-a', 1, null, NOW + 960 * HOUR),
    ...addCard(33, 'u-a', 1, null, NOW + 960 * HOUR),
    addLog(1, 31, NOW - HOUR), addLog(2, 31, NOW - 2 * HOUR), addLog(3, 32, NOW - HOUR),
    addLog(4, 33, NOW - HOUR), addLog(5, 33, NOW - 48 * HOUR), addLog(6, 31, NOW - HOUR, 'u-b'),
  ]);
  expect((await summary()).body.due).toBe(18);
});

test('due gồm thẻ hạn trước nửa đêm theo múi giờ của máy', async () => {
  // NOW is 19:00 on 9 Dec in Vietnam (tz=-420), so local midnight is 17:00 UTC.
  await env.DB.batch([...addCard(1, 'u-a', 1, null, NOW + 4 * HOUR), ...addCard(2, 'u-a', 1, null, NOW + 6 * HOUR)]);
  expect((await summary('u-a', '?tz=-420')).body.due).toBe(1);
  expect((await summary('u-a', '?tz=0')).body.due).toBe(2);
  expect((await summary('u-a', '?tz=abc')).body.due).toBe(2);
});

test('aiLimit là hạn mức riêng của người dùng', async () => {
  await env.DB.prepare("INSERT OR REPLACE INTO users (id, google_sub, email, created_at, ai_limit) VALUES ('u-l', 'sub-l', 'l@x.com', 1, 200)").run();
  expect((await summary('u-l')).body).toMatchObject({ aiLimit: 200, aiRemaining: 200 });
});

test('recent: 5 thẻ chưa xoá, mới nhất trước, đúng trường', async () => {
  await env.DB.batch([1, 2, 3, 4, 5, 6, 7].flatMap((n) => addCard(n, 'u-a', n * 10, n === 7 ? 99 : null)));
  const { body } = await summary();
  expect(body.recent.map((r) => r.id)).toEqual([id(6), id(5), id(4), id(3), id(2)]);
  expect(body.recent[0]).toEqual({ id: id(6), word: 'w6', meaning_vi: '["m"]', updated_at: 60 });
});

test('cần đăng nhập', async () => {
  expect((await app.request('/me/summary', {}, env)).status).toBe(401);
});

test('CORS: chỉ origin trong danh sách; preflight trả 204', async () => {
  const e = { ...env, ALLOWED_ORIGINS: 'chrome-extension://abc, https://app.example.workers.dev' } as Env;
  const ok = await app.request('/health', { headers: { Origin: 'chrome-extension://abc' } }, e);
  expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('chrome-extension://abc');
  const other = await app.request('/health', { headers: { Origin: 'https://evil.example' } }, e);
  expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  const pre = await app.request('/sync/push', { method: 'OPTIONS', headers: {
    Origin: 'https://app.example.workers.dev', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } }, e);
  expect(pre.status).toBe(204);
  expect(pre.headers.get('Access-Control-Allow-Headers')).toMatch(/authorization/i);
  const none = await app.request('/health', {}, { ...env, ALLOWED_ORIGINS: '' } as Env);
  expect(none.headers.get('Access-Control-Allow-Origin')).toBeNull();
});
