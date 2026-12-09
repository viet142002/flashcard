import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps, Env } from '../src/types';

const NOW = Date.UTC(2026, 11, 9, 12);
const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => NOW, uuid: () => 'x' };
const app = createApp(deps);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const summary = async (user = 'u-a') => {
  const res = await app.request('/me/summary', { headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, NOW)}` } }, env);
  return { status: res.status, body: await res.json<{ due: number; aiRemaining: number; recent: { id: string; word: string; meaning_vi: string; updated_at: number }[] }>() };
};
const addCard = (n: number, user: string, updatedAt: number, deleted: number | null = null, dueAt: number | null = NOW - 1) => [
  env.DB.prepare('INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, deleted_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)')
    .bind(id(n), user, id(1), `w${n}`, `w${n}`, '["m"]', updatedAt, deleted),
  ...(dueAt === null ? [] : [env.DB.prepare('INSERT INTO review_states (card_id, user_id, due_at, updated_at, seq) VALUES (?, ?, ?, 1, 1)').bind(id(n), user, dueAt)]),
];

beforeEach(async () => {
  await env.DB.batch(['cards', 'review_states', 'ai_usage'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

test('người dùng mới: không có gì', async () => {
  expect(await summary()).toEqual({ status: 200, body: { due: 0, aiRemaining: 50, recent: [] } });
});

test('due chỉ đếm thẻ của mình, chưa xoá, đến hạn; aiRemaining theo ngày UTC', async () => {
  await env.DB.batch([
    ...addCard(1, 'u-a', 10), ...addCard(2, 'u-a', 20, null, NOW), ...addCard(3, 'u-a', 30, null, NOW + 1),
    ...addCard(4, 'u-a', 40, 99), ...addCard(5, 'u-b', 50), ...addCard(6, 'u-a', 60, null, null),
    env.DB.prepare("INSERT INTO ai_usage VALUES ('u-a', '2026-12-09', 7), ('u-a', '2026-12-08', 40)"),
  ]);
  const { body } = await summary();
  expect(body.due).toBe(2);
  expect(body.aiRemaining).toBe(43);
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
