import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps } from '../src/types';

const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => 'x' };
const app = createApp(deps);
const words = async (user = 'u1') =>
  app.request('/words', { headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}` } }, env);
const card = (id: string, over: { user?: string; meaning?: string; source?: string; deleted?: number | null; at?: number; stability?: number } = {}) => env.DB.batch([
  env.DB.prepare("INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, meaning_source, updated_at, deleted_at, seq) VALUES (?, ?, 'd', ?, ?, ?, ?, ?, ?, 1)")
    .bind(id, over.user ?? 'u1', `${id}s`, id, over.meaning ?? '["một","hai"]', over.source ?? 'dict', over.at ?? 1, over.deleted ?? null),
  ...(over.stability === undefined ? [] : [env.DB.prepare('INSERT INTO review_states (card_id, user_id, due_at, updated_at, stability, reps) VALUES (?, ?, 1, 1, ?, 1)').bind(id, over.user ?? 'u1', over.stability)]),
]);

beforeEach(async () => {
  await env.DB.batch([...['cards', 'review_states', 'users'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
    env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1', 'u1', 'u1@x.com', 0)")]);
});

test('từ đang học của mình, mới sửa trước; bỏ thẻ xoá, bộ có sẵn, thẻ nhớ chắc và thẻ người khác (FR-29)', async () => {
  await card('bank'); await card('learning', { at: 5, stability: 89 });
  await card('gone', { deleted: 9 }); await card('make', { source: 'bo-san' }); await card('known', { stability: 90 }); await card('other', { user: 'u2' });
  expect(await (await words()).json()).toEqual({ words: [
    { id: 'learning', word: 'learnings', lemma: 'learning', meaning: 'một' }, { id: 'bank', word: 'banks', lemma: 'bank', meaning: 'một' }] });
});

test('nghĩa không phải JSON hợp lệ không làm hỏng cả danh sách', async () => {
  await card('odd', { meaning: 'không phải json' });
  expect(await (await words()).json()).toEqual({ words: [{ id: 'odd', word: 'odds', lemma: 'odd', meaning: '' }] });
});

test('cần đăng nhập', async () => {
  expect((await app.request('/words', {}, env)).status).toBe(401);
  expect((await words('khong-co')).status).toBe(401);
});
