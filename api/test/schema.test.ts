import { env } from './helpers';
import { expect, test } from 'vitest';
import { createApp } from '../src/app';

const columns = async (table: string) =>
  (await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map((c) => c.name);

test('bảng đủ cột theo FRD', async () => {
  expect(await columns('cards')).toEqual(expect.arrayContaining(
    ['word', 'lemma', 'meaning_vi', 'ipa', 'example', 'source_sentence', 'source_url', 'tags', 'meaning_source', 'updated_at', 'deleted_at', 'seq']));
  expect(await columns('review_states')).toEqual(expect.arrayContaining(['state', 'last_review_at']));
  expect(await columns('users')).toContain('seq');
});

test('dictionary khoá chính là (word, pos)', async () => {
  const insert = () => env.DB.prepare("INSERT INTO dictionary (word, pos, meanings_json) VALUES ('bank', 'noun', '[]')").run();
  await insert();
  await expect(insert()).rejects.toThrow(/UNIQUE/);
});

test('GET /health trả ok', async () => {
  const app = createApp({} as never);
  const res = await app.request('/health', {}, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
