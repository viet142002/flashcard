import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { aiCacheKey } from '../src/aicache';
import { signSession } from '../src/session';
import type { Deps } from '../src/types';

let modelCalls = 0;
const deps: Deps = {
  verifyGoogle: async () => null, now: () => 5000, uuid: () => 'x',
  runModel: async () => { modelCalls++; return ''; },
};
const app = createApp(deps);
const post = async (body: unknown, auth = true) => app.request('/lookup', {
  method: 'POST', body: JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${await signSession('u1', env.SESSION_SECRET, 5000)}` } : {}) },
}, env);

beforeEach(async () => {
  modelCalls = 0;
  await env.DB.batch([env.DB.prepare('DELETE FROM dictionary'), env.DB.prepare('DELETE FROM ai_cache'), env.DB.prepare('DELETE FROM cards'), env.DB.prepare('DELETE FROM users'),
    env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1', 'u1', 'u1@x.com', 0)"),
    env.DB.prepare("INSERT INTO dictionary VALUES ('bank', 'noun', '/bæŋk/', '[\"Bờ.\",\"Ngân hàng.\"]', '[\"On the bank.\"]')")]);
});

test('chuẩn hoá từ, trả từ điển, không gọi AI', async () => {
  const res = await post({ word: ' Bank ' });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ lemma: 'bank', found: true, ipa: '/bæŋk/', ai: null, duplicate: null,
    entries: [{ pos: 'noun', ipa: '/bæŋk/', meanings: ['Bờ.', 'Ngân hàng.'], examples: ['On the bank.'] }] });
  expect(modelCalls).toBe(0);
});

const addCard = (id: string, user: string, word: string, lemma: string, updatedAt: number, deleted: number | null = null) =>
  env.DB.prepare("INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, deleted_at, seq) VALUES (?, ?, 'd', ?, ?, '[\"bờ\"]', ?, ?, 1)")
    .bind(id, user, word, lemma, updatedAt, deleted).run();
const duplicateOf = async (word: string) => (await (await post({ word })).json<{ duplicate: { id: string } | null }>()).duplicate;

test('duplicate: thẻ cùng từ gốc của chính mình, chưa xoá, mới nhất; đủ cột để push lại', async () => {
  await addCard('cu', 'u1', 'bank', 'bank', 1);
  await addCard('moi', 'u1', 'Banks', 'bank', 2);
  await addCard('xoa', 'u1', 'bank', 'bank', 3, 9);
  await addCard('khac', 'u2', 'bank', 'bank', 4);
  expect(await duplicateOf('Bank')).toEqual({ id: 'moi', deck_id: 'd', word: 'Banks', lemma: 'bank', meaning_vi: '["bờ"]', ipa: '', example: '',
    source_sentence: '', sentence_vi: '', source_url: '', tags: '', meaning_source: '', updated_at: 2 });
});

test('duplicate: thẻ cũ lưu lemma chưa chuẩn hoá vẫn khớp theo từ đang tra', async () => {
  await addCard('a', 'u1', 'went', 'went', 1);
  expect((await duplicateOf('went'))?.id).toBe('a');
});

test('người dùng không còn tồn tại → 401', async () => {
  await env.DB.prepare('DELETE FROM users').run();
  expect((await post({ word: 'bank' })).status).toBe(401);
});

test('từ không có trong từ điển: found false', async () => {
  expect(await (await post({ word: 'zzzqx' })).json()).toMatchObject({ lemma: 'zzzqx', found: false, entries: [], ipa: '' });
});

test('đầu vào sai → 400; thiếu token → 401', async () => {
  expect((await post({ word: '   ' })).status).toBe(400);
  expect((await post({})).status).toBe(400);
  expect((await post({ word: 'a'.repeat(65) })).status).toBe(400);
  expect((await post({ word: 'bank', sentence: 'x'.repeat(301) })).status).toBe(400);
  expect((await post({ word: 'x'.repeat(10000) })).status).toBe(400);
  expect((await post({ word: 'bank' }, false)).status).toBe(401);
});

test('trả kết quả AI đã cache theo từ gốc và câu (banks cũng trúng); khác câu thì null', async () => {
  const ai = { index: 0, meaning_vi: 'bờ sông', note: '', model: 'm' };
  await env.DB.prepare('INSERT INTO ai_cache (key, result_json, created_at) VALUES (?, ?, 1)')
    .bind(await aiCacheKey('bank', 'We sat on the bank.'), JSON.stringify(ai)).run();
  expect(((await (await post({ word: 'banks', sentence: ' We sat on the bank. ' })).json()) as { ai: unknown }).ai).toEqual(ai);
  expect(((await (await post({ word: 'bank', sentence: ' We sat on the bank. ' })).json()) as { ai: unknown }).ai).toEqual(ai);
  expect(((await (await post({ word: 'bank', sentence: 'Another one.' })).json()) as { ai: unknown }).ai).toBeNull();
  expect(modelCalls).toBe(0);
});
