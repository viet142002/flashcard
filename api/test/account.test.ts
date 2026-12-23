import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps, Env } from '../src/types';

const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => 'x' };
const app = createApp(deps);
const call = async (method: string, path: string, user = 'u1', e: Partial<Env> = {}) => app.request(path, {
  method, headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}`, Origin: 'https://web.test' },
}, { ...env, ...e } as Env);
const count = async (table: string, where: string) => (await env.DB.prepare(`SELECT COUNT(*) n FROM ${table} WHERE ${where}`).first<{ n: number }>())!.n;

beforeEach(async () => {
  await env.DB.batch(['users', 'decks', 'cards', 'review_states', 'review_logs', 'ai_usage'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  for (const u of ['u1', 'u2']) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, google_sub, email, created_at) VALUES (?, ?, ?, 0)').bind(u, u, `${u}@x.com`),
      env.DB.prepare("INSERT INTO decks (id, user_id, name, updated_at) VALUES (?, ?, 'Chung', 1)").bind(`d-${u}`, u),
      env.DB.prepare("INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at) VALUES (?, ?, 'd', 'w', 'w', '[]', 1)").bind(`c-${u}`, u),
      env.DB.prepare('INSERT INTO review_states (card_id, user_id, due_at, updated_at) VALUES (?, ?, 1, 1)').bind(`c-${u}`, u),
      env.DB.prepare("INSERT INTO review_logs (id, user_id, card_id, rating, mode, reviewed_at) VALUES (?, ?, 'c', 3, 'flip', 1)").bind(`l-${u}`, u),
      env.DB.prepare("INSERT INTO ai_usage VALUES (?, '2026-12-09', 1)").bind(u),
    ]);
  }
});

test('DELETE /me xoá toàn bộ dữ liệu của mình, không đụng người khác (FR-16)', async () => {
  expect((await call('DELETE', '/me')).status).toBe(200);
  for (const t of ['decks', 'cards', 'review_states', 'review_logs', 'ai_usage']) {
    expect(await count(t, "user_id = 'u1'"), t).toBe(0);
    expect(await count(t, "user_id = 'u2'"), t).toBe(1);
  }
  expect(await count('users', '1=1')).toBe(1);
  expect((await call('GET', '/sync/pull')).status).toBe(401);
});

test('mọi bảng có cột user_id đều được DELETE /me dọn', async () => {
  const tables = (await env.DB.prepare("SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table' AND p.name = 'user_id'").all<{ name: string }>()).results.map((r) => r.name);
  expect(tables.sort()).toEqual(['ai_usage', 'cards', 'decks', 'reminders', 'review_logs', 'review_states', 'shared_decks']);
});

test('email bị bỏ khỏi danh sách: phiên cũ hết dùng được, nhưng vẫn xoá được dữ liệu', async () => {
  const gone = { ALLOWED_EMAILS: 'u2@x.com' };
  for (const [method, path] of [['GET', '/me/summary'], ['GET', '/sync/pull'], ['GET', '/decks'], ['POST', '/sync/push'], ['POST', '/lookup']]) {
    expect((await call(method!, path!, 'u1', gone)).status, path).toBe(401);
  }
  expect((await call('DELETE', '/me', 'u1', gone)).status).toBe(200);
});

test('quá nhiều yêu cầu → 429, tính theo người dùng', async () => {
  const keys: string[] = [];
  const limited = { RATE_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } } };
  expect((await call('GET', '/sync/pull', 'u1', limited)).status).toBe(429);
  expect(keys).toEqual(['u1']);
  const login = await app.request('/auth/google', { method: 'POST', body: '{}', headers: { 'CF-Connecting-IP': '1.2.3.4' } }, { ...env, ...limited } as Env);
  expect(login.status).toBe(429);
  expect(keys[1]).toBe('ip:1.2.3.4');
});

test('CORS cho phép DELETE từ web', async () => {
  const res = await app.request('/me', { method: 'OPTIONS', headers: { Origin: 'https://web.test', 'Access-Control-Request-Method': 'DELETE' } }, { ...env, ALLOWED_ORIGINS: 'https://web.test' } as Env);
  expect(res.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
});
