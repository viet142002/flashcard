import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps } from '../src/types';

const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => 'x' };
const app = createApp(deps);
const call = async (path: string, body?: unknown, user = 'u1') => app.request(path, {
  method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body),
  headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}` },
}, env);

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM users'), env.DB.prepare('DELETE FROM cards'),
    env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1', 'u1', 'u1@x.com', 0), ('u2', 'u2', 'u2@x.com', 0)")]);
});

test('mặc định 20 thẻ mới, pull trả về; đổi thì chỉ đổi của mình', async () => {
  expect(await (await call('/sync/pull')).json()).toMatchObject({ newPerDay: 20 });
  expect((await call('/me/settings', { newPerDay: 5 })).status).toBe(200);
  expect(await (await call('/sync/pull')).json()).toMatchObject({ newPerDay: 5 });
  expect(await (await call('/sync/pull', undefined, 'u2')).json()).toMatchObject({ newPerDay: 20 });
});

test('chỉ nhận số nguyên 0 đến 100; cần tài khoản còn tồn tại', async () => {
  for (const newPerDay of [-1, 101, 1.5, '5', null]) expect((await call('/me/settings', { newPerDay })).status).toBe(400);
  expect((await call('/me/settings', {})).status).toBe(400);
  expect((await call('/me/settings', { newPerDay: 0 })).status).toBe(200);
  expect((await call('/me/settings', { newPerDay: 5 }, 'khong-co')).status).toBe(401);
});

test('summary đếm thẻ mới theo mức đã chọn', async () => {
  await env.DB.batch(Array.from({ length: 8 }, (_, i) => env.DB.prepare(
    "INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, seq) VALUES (?, 'u1', 'd', 'w', 'w', '[\"m\"]', 1, 1)").bind(`c${i}`)));
  const due = async () => (await (await call('/me/summary')).json<{ due: number }>()).due;
  expect(await due()).toBe(8);
  await call('/me/settings', { newPerDay: 3 });
  expect(await due()).toBe(3);
});
