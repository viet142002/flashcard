import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps } from '../src/types';

const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => 'x' };
const app = createApp(deps);
const decks = async (user = 'u1') =>
  app.request('/decks', { headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}` } }, env);

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM decks'), env.DB.prepare('DELETE FROM users'),
    env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1', 'u1', 'u1@x.com', 0)")]);
});

test('chỉ trả bộ của mình và chưa xoá', async () => {
  const add = (id: string, user: string, deleted: number | null) => env.DB.prepare(
    "INSERT INTO decks (id, user_id, name, is_default, updated_at, deleted_at, seq) VALUES (?, ?, ?, 0, 1, ?, 1)").bind(id, user, id, deleted).run();
  await add('a', 'u1', null); await add('b', 'u1', 9); await add('c', 'u2', null);
  expect(await (await decks()).json()).toEqual({ decks: [{ id: 'a', name: 'a', is_default: 0 }] });
});

test('cần đăng nhập và tài khoản còn tồn tại', async () => {
  expect((await app.request('/decks', {}, env)).status).toBe(401);
  expect((await decks('khong-co')).status).toBe(401);
});
