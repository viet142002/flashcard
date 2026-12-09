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
  await env.DB.batch([env.DB.prepare('DELETE FROM dictionary'), env.DB.prepare('DELETE FROM ai_cache'),
    env.DB.prepare("INSERT INTO dictionary VALUES ('bank', 'noun', '/bæŋk/', '[\"Bờ.\",\"Ngân hàng.\"]', '[\"On the bank.\"]')")]);
});

test('chuẩn hoá từ, trả từ điển, không gọi AI', async () => {
  const res = await post({ word: ' Bank ' });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ lemma: 'bank', found: true, ipa: '/bæŋk/', ai: null,
    entries: [{ pos: 'noun', ipa: '/bæŋk/', meanings: ['Bờ.', 'Ngân hàng.'], examples: ['On the bank.'] }] });
  expect(modelCalls).toBe(0);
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
