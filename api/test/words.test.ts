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

const tagsOf = async (id: string) => (await env.DB.prepare('SELECT tags, updated_at, seq FROM cards WHERE id = ?').bind(id).first<{ tags: string; updated_at: number; seq: number }>())!;
const mark = async (id: string, known: unknown, user = 'u1') =>
  app.request(`/words/${id}/known`, { method: 'POST', body: JSON.stringify({ known }), headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}`, 'Content-Type': 'application/json' } }, env);

test('đánh dấu đã thuộc: gắn tag, đẩy seq để máy khác nhận, hết có trong danh sách; bỏ đánh dấu thì trở lại', async () => {
  await card('bank');
  await env.DB.prepare("UPDATE cards SET tags = 'news' WHERE id = 'bank'").run();
  expect((await mark('bank', true)).status).toBe(200);
  expect(await tagsOf('bank')).toEqual({ tags: 'news, đã thuộc', updated_at: 5000, seq: 1 });
  expect(await (await words()).json()).toEqual({ words: [] });
  const pulled = await (await app.request('/sync/pull?since=0', { headers: { Authorization: `Bearer ${await signSession('u1', env.SESSION_SECRET, 5000)}` } }, env)).json<{ items: { row: { id: string; tags: string } }[] }>();
  expect(pulled.items.map((i) => i.row.tags)).toContain('news, đã thuộc');
  expect((await mark('bank', false)).status).toBe(200);
  expect((await tagsOf('bank')).tags).toBe('news');
  expect((await tagsOf('bank')).updated_at).toBe(5001);
});

test('không đánh dấu được thẻ người khác, thẻ đã xoá hay dữ liệu sai', async () => {
  await card('other', { user: 'u2' }); await card('gone', { deleted: 9 }); await card('bank');
  expect((await mark('other', true)).status).toBe(404);
  expect((await mark('gone', true)).status).toBe(404);
  expect((await mark('bank', 'yes')).status).toBe(400);
  expect((await app.request('/words/bank/known', { method: 'POST' }, env)).status).toBe(401);
});
