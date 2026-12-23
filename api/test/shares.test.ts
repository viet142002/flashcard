import { beforeEach, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps } from '../src/types';

let n = 0;
const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => `share-${++n}` };
const app = createApp(deps);
const call = async (method: string, path: string, user = 'u1', body?: unknown) => app.request(path, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}` },
}, env);
const card = (id: string, user: string, deck: string, word: string, deleted: number | null = null) => env.DB.prepare(
  "INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, ipa, example, source_sentence, source_url, tags, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, '[\"nghĩa\"]', '/x/', 'ex', 'câu riêng tư', 'https://private.test', 'mật', 1, ?)")
  .bind(id, user, deck, word, word, deleted).run();
const share = async (deckId = 'd1', user = 'u1') => call('POST', '/shares', user, { deckId });

beforeEach(async () => {
  n = 0;
  await env.DB.batch(['users', 'decks', 'cards', 'shared_decks'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1', 'u1', 'u1@x.com', 0), ('u2', 'u2', 'u2@x.com', 0)"),
    env.DB.prepare("INSERT INTO decks (id, user_id, name, updated_at) VALUES ('d1', 'u1', 'IT', 1), ('empty', 'u1', 'Trống', 1), ('d2', 'u2', 'Khác', 1)"),
  ]);
  await card('a', 'u1', 'd1', 'bank');
  await card('b', 'u1', 'd1', 'gone', 9);
});

test('chia sẻ bộ của mình; người được mời khác đọc được, không kèm câu gốc, link, tag', async () => {
  const res = await share();
  expect(await res.json()).toEqual({ id: 'share-1', count: 1 });
  const got = await call('GET', '/shares/share-1', 'u2');
  expect(await got.json()).toEqual({ name: 'IT', cards: [{ word: 'bank', meanings: ['nghĩa'], ipa: '/x/', example: 'ex' }] });
});

test('chia sẻ lại cùng bộ: giữ link, cập nhật nội dung', async () => {
  await share();
  await card('c', 'u1', 'd1', 'river');
  expect(await (await share()).json()).toEqual({ id: 'share-1', count: 2 });
  expect(await (await call('GET', '/shares')).json()).toEqual({ shares: [{ id: 'share-1', deck_id: 'd1', name: 'IT', count: 2 }] });
});

test('chỉ chia sẻ được bộ của mình; bộ trống bị từ chối', async () => {
  expect((await share('d2')).status).toBe(404);
  expect((await share('empty')).status).toBe(400);
  expect((await call('POST', '/shares', 'u1', {})).status).toBe(400);
});

test('chỉ chủ mới thu hồi được; thu hồi rồi thì link hết dùng', async () => {
  await share();
  expect((await call('DELETE', '/shares/share-1', 'u2')).status).toBe(404);
  expect(await (await call('GET', '/shares', 'u2')).json()).toEqual({ shares: [] });
  expect((await call('DELETE', '/shares/share-1')).status).toBe(200);
  expect((await call('GET', '/shares/share-1', 'u2')).status).toBe(404);
});

test('cần đăng nhập; xoá tài khoản thì link mất', async () => {
  await share();
  expect((await app.request('/shares/share-1', {}, env)).status).toBe(401);
  await call('DELETE', '/me');
  expect((await call('GET', '/shares/share-1', 'u2')).status).toBe(404);
});
