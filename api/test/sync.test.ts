import { beforeEach, describe, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import { PULL_SQL } from '../src/sync';
import type { Deps, SyncItem } from '../src/types';

const deps: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => 'x' };
const app = createApp(deps);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const auth = async (user: string) => ({ Authorization: `Bearer ${await signSession(user, env.SESSION_SECRET, 5000)}`, 'Content-Type': 'application/json' });
const push = async (changes: unknown, user = 'u-a') =>
  app.request('/sync/push', { method: 'POST', body: JSON.stringify({ changes }), headers: await auth(user) }, env);
const pull = async (since = 0, limit?: number, user = 'u-a') => {
  const res = await app.request(`/sync/pull?since=${since}${limit ? `&limit=${limit}` : ''}`, { headers: await auth(user) }, env);
  return { status: res.status, body: await res.json<{ seq: number; items: SyncItem[]; more: boolean }>() };
};

const deck = (n: number, extra = {}): SyncItem => ({ table: 'decks', row: { id: id(n), name: `Bộ ${n}`, updated_at: 10, deleted_at: null, ...extra } });
const card = (n: number, extra = {}): SyncItem => ({ table: 'cards', row: {
  id: id(100 + n), deck_id: id(1), word: 'bank', lemma: 'bank', meaning_vi: '["bờ"]', ipa: '/bæŋk/', example: 'e',
  source_sentence: 's', source_url: 'https://x.test', tags: 'a,b', meaning_source: 'ai', updated_at: 10, deleted_at: null, ...extra } });
const state = (n: number, extra = {}): SyncItem => ({ table: 'review_states', row: {
  card_id: id(100 + n), state: 1, due_at: 99, last_review_at: 50, stability: 1.5, difficulty: 4.2, reps: 1, lapses: 0, updated_at: 10, ...extra } });
const log = (n: number, extra = {}): SyncItem => ({ table: 'review_logs', row: { id: id(200 + n), card_id: id(100 + n), rating: 3, mode: 'flip', reviewed_at: 60, ...extra } });
const count = async (table: string) => (await env.DB.prepare(`SELECT COUNT(*) n FROM ${table}`).first<{ n: number }>())!.n;

beforeEach(async () => {
  await env.DB.batch(['users', 'decks', 'cards', 'review_states', 'review_logs'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.batch(['u-a', 'u-b'].map((u) => env.DB.prepare('INSERT INTO users (id, google_sub, email, created_at, seq) VALUES (?, ?, ?, 0, 0)').bind(u, u, `${u}@x.com`)));
  await push([deck(1)]);
});

describe('push và pull', () => {
  test('sentence_vi được lưu; client cũ không gửi trường này thì không xoá mất', async () => {
    await push([card(1, { sentence_vi: 'Chúng tôi ngồi trên bờ.' })]);
    await push([card(1, { updated_at: 20, tags: 'moi' })]);
    const { body } = await pull();
    expect(body.items.find((i) => i.table === 'cards')!.row).toMatchObject({ tags: 'moi', sentence_vi: 'Chúng tôi ngồi trên bờ.' });
  });

  test('thẻ được lưu đủ cột, thuộc người dùng của phiên dù body ghi user_id khác', async () => {
    const c = card(1, { user_id: 'u-b' });
    const res = await push([c, state(1), log(1)]);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ applied: 3, ignored: 0 });
    const { body } = await pull();
    const got = body.items.find((i) => i.table === 'cards')!.row;
    expect(got).toMatchObject({ id: id(101), deck_id: id(1), word: 'bank', lemma: 'bank', meaning_vi: '["bờ"]', ipa: '/bæŋk/', tags: 'a,b', deleted_at: null });
    expect(got).not.toHaveProperty('user_id');
    expect(body.items.map((i) => i.table).sort()).toEqual(['cards', 'decks', 'review_logs', 'review_states']);
    expect((await env.DB.prepare('SELECT user_id FROM cards').first<{ user_id: string }>())!.user_id).toBe('u-a');
    expect((await pull(0, undefined, 'u-b')).body.items).toEqual([]);
  });

  test('push lại đúng lô cũ: không trùng, seq của dòng không đổi', async () => {
    const batch = [card(1), state(1), log(1)];
    await push(batch);
    const before = await env.DB.prepare('SELECT seq FROM cards').first<{ seq: number }>();
    const res = await push(batch);
    expect(await res.json()).toMatchObject({ applied: 0, ignored: 3 });
    expect(await count('cards')).toBe(1);
    expect((await env.DB.prepare('SELECT seq FROM cards').first<{ seq: number }>())!.seq).toBe(before!.seq);
  });

  test('cũ hơn hoặc bằng thì thua, mới hơn thắng với seq mới', async () => {
    await push([card(1, { updated_at: 10, word: 'v10' })]);
    const s10 = (await env.DB.prepare('SELECT seq FROM cards').first<{ seq: number }>())!.seq;
    await push([card(1, { updated_at: 5, word: 'v5' })]);
    await push([card(1, { updated_at: 10, word: 'tie' })]);
    expect(await env.DB.prepare('SELECT word, seq FROM cards').first()).toEqual({ word: 'v10', seq: s10 });
    await push([card(1, { updated_at: 11, word: 'v11' })]);
    const row = await env.DB.prepare('SELECT word, seq FROM cards').first<{ word: string; seq: number }>();
    expect(row!.word).toBe('v11');
    expect(row!.seq).toBeGreaterThan(s10);
  });

  test('xoá mềm vẫn được pull', async () => {
    await push([card(1, { deleted_at: 20, updated_at: 20 })]);
    const item = (await pull()).body.items.find((i) => i.table === 'cards')!;
    expect(item.row.deleted_at).toBe(20);
  });

  test('mốc pull theo seq server: thay đổi có updated_at rất nhỏ đến muộn vẫn được nhận', async () => {
    await push([card(1, { updated_at: 1000 })]);
    const first = await pull();
    await push([card(2, { updated_at: 5 })]);
    const next = await pull(first.body.seq);
    expect(next.body.items.map((i) => i.row.id)).toEqual([id(102)]);
    expect(next.body.seq).toBeGreaterThan(first.body.seq);
    expect((await pull(next.body.seq)).body).toEqual({ seq: next.body.seq, items: [], more: false, newPerDay: 20, userId: 'u-a' });
  });

  test('phân trang qua nhiều lô không bỏ, không lặp, không cắt giữa lô', async () => {
    for (const batch of [0, 1, 2]) await push(Array.from({ length: 15 }, (_, i) => card(batch * 15 + i + 1)));
    const seen: unknown[] = [];
    let since = 0, more = true, pages = 0;
    while (more) {
      const { body } = await pull(since, 25);
      body.items.forEach((i) => seen.push(i.row.id));
      since = body.seq; more = body.more; pages++;
      expect(pages).toBeLessThan(10);
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(46); // 45 cards + the default deck pushed in beforeEach
  });
});

describe('quyền sở hữu', () => {
  test('review_states trỏ thẻ người khác hoặc không tồn tại → 400 và không ghi gì', async () => {
    await env.DB.prepare('INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?, 1, 1)')
      .bind(id(105), 'u-b', id(900), 'w', 'w', '[]').run();
    for (const bad of [state(5), state(9)]) {
      const before = await count('cards');
      const res = await push([card(1), bad]);
      expect(res.status).toBe(400);
      expect(await count('cards')).toBe(before);
    }
    expect((await push([log(5)])).status).toBe(400);
  });
  test('cards.deck_id của người khác → 400; id thẻ đã thuộc người khác → 409', async () => {
    await env.DB.prepare('INSERT INTO decks (id, user_id, name, updated_at, seq) VALUES (?, ?, ?, 1, 1)').bind(id(50), 'u-b', 'riêng').run();
    expect((await push([card(1, { deck_id: id(50) })])).status).toBe(400);
    await env.DB.prepare('INSERT INTO cards (id, user_id, deck_id, word, lemma, meaning_vi, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?, 1, 1)')
      .bind(id(177), 'u-b', id(50), 'w', 'w', '[]').run();
    expect((await push([card(77)])).status).toBe(409);
    expect((await push([deck(50)])).status).toBe(409);
  });
  test('thẻ và review_state trong cùng một lô được chấp nhận', async () => {
    expect((await push([card(1), state(1)])).status).toBe(200);
  });
  test('bộ "Chung" không xoá được và client không tự đặt is_default', async () => {
    const chung = (await env.DB.prepare('SELECT id FROM decks').first<{ id: string }>())!.id;
    await env.DB.prepare('UPDATE decks SET is_default = 1').run();
    expect((await push([{ table: 'decks', row: { id: chung, name: 'x', updated_at: 99, deleted_at: 99 } }])).status).toBe(400);
    await push([deck(2, { is_default: 1 })]);
    expect(await env.DB.prepare('SELECT is_default FROM decks WHERE id = ?').bind(id(2)).first()).toEqual({ is_default: 0 });
  });
  test('review_logs chỉ thêm: id cũ với nội dung khác bị bỏ qua', async () => {
    await push([card(1), log(1, { rating: 3 })]);
    const res = await push([log(1, { rating: 1 })]);
    expect(await res.json()).toMatchObject({ applied: 0, ignored: 1 });
    expect(await env.DB.prepare('SELECT rating FROM review_logs').first()).toEqual({ rating: 3 });
  });
});

describe('kiểm tra đầu vào và đăng nhập', () => {
  test('0 hoặc 21 mục, table lạ, thiếu id hoặc updated_at, UUID sai → 400', async () => {
    expect((await push([])).status).toBe(400);
    expect((await push(Array.from({ length: 21 }, (_, i) => card(i + 1)))).status).toBe(400);
    expect((await push([{ table: 'users', row: { id: id(1) } }])).status).toBe(400);
    expect((await push([card(1, { id: undefined })])).status).toBe(400);
    expect((await push([card(1, { updated_at: undefined })])).status).toBe(400);
    expect((await push([card(1, { id: 'not-a-uuid' })])).status).toBe(400);
    expect((await push([card(1, { updated_at: 'now' })])).status).toBe(400);
    expect((await push([card(1, { meaning_vi: 'bờ' })])).status).toBe(400);
    expect((await push('nope')).status).toBe(400);
    expect(await count('cards')).toBe(0);
  });
  test('tên bảng trùng thuộc tính của Object → 400, không phải 500', async () => {
    for (const table of ['constructor', 'toString', '__proto__']) expect((await push([{ table, row: {} }])).status).toBe(400);
  });
  test('thiếu token → 401; token của người dùng đã bị xoá → 401', async () => {
    expect((await app.request('/sync/pull', {}, env)).status).toBe(401);
    expect((await app.request('/sync/push', { method: 'POST', body: '{}' }, env)).status).toBe(401);
    await env.DB.prepare("DELETE FROM users WHERE id = 'u-a'").run();
    expect((await push([card(1)])).status).toBe(401);
    expect((await pull()).status).toBe(401);
  });
});

describe('chi phí pull', () => {
  test('review_states và review_logs có user_id do server đặt, không lấy từ body', async () => {
    await push([card(1), { ...state(1), row: { ...state(1).row, user_id: 'u-b' } }, { ...log(1), row: { ...log(1).row, user_id: 'u-b' } }]);
    expect(await env.DB.prepare('SELECT user_id FROM review_states').first()).toEqual({ user_id: 'u-a' });
    expect(await env.DB.prepare('SELECT user_id FROM review_logs').first()).toEqual({ user_id: 'u-a' });
    const items = (await pull()).body.items.filter((i) => i.table === 'review_states' || i.table === 'review_logs');
    expect(items).toHaveLength(2);
    items.forEach((i) => expect(i.row).not.toHaveProperty('user_id'));
  });
  test('mọi truy vấn pull dùng index (user_id, seq), không quét bảng, không join', async () => {
    for (const [table, sql] of Object.entries(PULL_SQL)) {
      const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind('u-a', 0, 101).all<{ detail: string }>();
      const text = plan.results.map((r) => r.detail).join(' | ');
      expect(text, table).toMatch(/USING (COVERING )?INDEX \w+_user_seq \(user_id=\? AND seq>\?\)/);
      expect(text, table).not.toMatch(/SCAN/);
    }
  });
});
