import { beforeEach, describe, expect, test } from 'vitest';
import { Db } from '../src/lib/db';
import { createStore, type Store } from '../src/lib/store';
import type { ImportRow } from '../src/lib/transfer';
import type { Card } from '../src/types';

let db: Db;
let store: Store;
let now = 1000;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const DECK = 'deck-chung';
let dbCount = 0;

const card = (over: Partial<Card> = {}): Card => ({
  id: uuid(), deck_id: DECK, word: 'bank', lemma: 'bank', meaning_vi: '["bờ sông","ngân hàng"]', ipa: '/bæŋk/', example: '', source_sentence: '',
  source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over,
});
const addCard = async (over: Partial<Card> = {}, reps = 0, dueAt = 0) => {
  const c = card(over);
  await db.cards.put(c);
  await db.reviewStates.put({ card_id: c.id, state: reps ? 2 : 0, due_at: dueAt, last_review_at: null, stability: 0, difficulty: 0, reps, lapses: 0, updated_at: 1, seq: 1 });
  return c;
};
const outboxKeys = async () => (await db.outbox.toArray()).map((o) => `${o.table}:${o.id}`);

beforeEach(async () => {
  db = new Db(`test-${++dbCount}`);
  now = 1000; n = 0;
  store = createStore(db, { now: () => now, uuid });
  await db.decks.put({ id: DECK, name: 'Chung', is_default: 1, updated_at: 1, deleted_at: null, seq: 1 });
});

describe('thẻ', () => {
  test('saveCard ghi bảng và outbox; sửa hai lần chỉ còn một dòng outbox với bản mới nhất', async () => {
    const c = await addCard();
    await store.saveCard({ ...c, word: 'banks' });
    now = 2000;
    await store.saveCard({ ...c, word: 'bankz' });
    expect((await db.cards.get(c.id))!.word).toBe('bankz');
    const out = await db.outbox.toArray();
    expect(out).toHaveLength(1);
    expect((out[0].row as { word: string }).word).toBe('bankz');
    expect((out[0].row as { updated_at: number }).updated_at).toBeGreaterThanOrEqual(2000);
  });
  test('deleteCards xoá mềm; restoreCards đặt updated_at lớn hơn lúc xoá kể cả khi đồng hồ lùi', async () => {
    const c = await addCard();
    now = 5000;
    await store.deleteCards([c.id]);
    const deleted = (await db.cards.get(c.id))!;
    expect(deleted.deleted_at).toBe(deleted.updated_at);
    expect(await store.listCards({})).toEqual([]);
    now = 100; // clock went backwards
    await store.restoreCards([c.id]);
    const back = (await db.cards.get(c.id))!;
    expect(back.deleted_at).toBeNull();
    expect(back.updated_at).toBeGreaterThan(deleted.updated_at);
    expect(await store.listCards({})).toHaveLength(1);
  });
  test('moveCards đổi bộ và đưa từng thẻ vào outbox', async () => {
    await db.decks.put({ id: 'd2', name: 'Báo', is_default: 0, updated_at: 1, deleted_at: null, seq: 1 });
    const a = await addCard(); const b = await addCard();
    await store.moveCards([a.id, b.id], 'd2');
    expect((await db.cards.get(a.id))!.deck_id).toBe('d2');
    expect(await outboxKeys()).toHaveLength(2);
  });
  test('createCard tạo thẻ và review_state đến hạn ngay, hai dòng outbox', async () => {
    const c = await store.createCard({ deckId: DECK, word: ' Bank ', meanings: ['bờ', 'ngân hàng'], ipa: '/x/', example: 'e' });
    expect(c).toMatchObject({ word: 'Bank', lemma: 'bank', meaning_vi: '["bờ","ngân hàng"]', meaning_source: 'manual', deleted_at: null });
    expect(await db.reviewStates.get(c.id)).toMatchObject({ state: 0, due_at: 1000, reps: 0 });
    expect((await outboxKeys()).sort()).toEqual([`cards:${c.id}`, `review_states:${c.id}`].sort());
  });
  test('đầu vào vượt giới hạn của API bị từ chối và không ghi gì', async () => {
    const c = await addCard();
    await db.outbox.clear();
    await expect(store.saveCard({ ...c, word: 'x'.repeat(65) })).rejects.toThrow(/từ/i);
    await expect(store.saveCard({ ...c, word: '   ' })).rejects.toThrow();
    await expect(store.saveCard({ ...c, meaning_vi: '[]' })).rejects.toThrow(/nghĩa/i);
    await expect(store.saveCard({ ...c, meaning_vi: 'không phải json' })).rejects.toThrow(/nghĩa/i);
    await expect(store.saveCard({ ...c, meaning_vi: JSON.stringify(['y'.repeat(2100)]) })).rejects.toThrow(/nghĩa/i);
    await expect(store.saveCard({ ...c, tags: 't'.repeat(501) })).rejects.toThrow(/tag/i);
    await expect(store.createCard({ deckId: DECK, word: 'ok', meanings: [], ipa: '', example: '' })).rejects.toThrow();
    await expect(store.createCard({ deckId: 'khong-co', word: 'ok', meanings: ['a'], ipa: '', example: '' })).rejects.toThrow(/bộ/i);
    expect(await outboxKeys()).toEqual([]);
    expect((await db.cards.get(c.id))!.word).toBe('bank');
  });
});

describe('listCards', () => {
  test('lọc theo bộ, tag chính xác, từ khoá trong từ và nghĩa, bỏ thẻ đã xoá', async () => {
    await db.decks.put({ id: 'd2', name: 'Báo', is_default: 0, updated_at: 1, deleted_at: null, seq: 1 });
    const a = await addCard({ word: 'Bank', tags: 'news, it', meaning_vi: '["bờ sông"]' });
    const b = await addCard({ word: 'river', deck_id: 'd2', tags: 'nature', meaning_vi: '["Sông ngòi"]' });
    await addCard({ word: 'gone', deleted_at: 5 });
    await addCard({ word: 'x', tags: 'newsletter', meaning_vi: '["khác"]' });
    expect((await store.listCards({ deckId: 'd2' })).map((c) => c.id)).toEqual([b.id]);
    expect((await store.listCards({ tag: 'news' })).map((c) => c.id)).toEqual([a.id]);
    expect((await store.listCards({ query: 'BANK' })).map((c) => c.id)).toEqual([a.id]);
    expect((await store.listCards({ query: 'sông' })).map((c) => c.id).sort()).toEqual([a.id, b.id].sort());
    expect((await store.listCards({ deckId: 'd2', query: 'bank' }))).toEqual([]);
  });
  test('gõ không dấu vẫn ra; gõ có dấu thì khớp đúng dấu', async () => {
    const a = await addCard({ word: 'resilient', meaning_vi: '["kiên cường"]' });
    const b = await addCard({ word: 'bank', meaning_vi: '["bờ sông"]' });
    const c = await addCard({ word: 'go', meaning_vi: '["Đi"]' });
    const ids = async (query: string) => (await store.listCards({ query })).map((x) => x.id);
    expect(await ids('kien cuong')).toEqual([a.id]);
    expect(await ids('bo song')).toEqual([b.id]);
    expect(await ids('di')).toEqual([c.id]);
    expect(await ids('bó')).toEqual([]);
  });
  test('lọc theo trạng thái mới, đến hạn, đang học', async () => {
    const fresh = await addCard({}, 0, 0);
    const due = await addCard({}, 3, 900);
    const later = await addCard({}, 3, 5000);
    expect((await store.listCards({ status: 'new' })).map((c) => c.id)).toEqual([fresh.id]);
    expect((await store.listCards({ status: 'due' })).map((c) => c.id)).toEqual([due.id]);
    expect((await store.listCards({ status: 'learning' })).map((c) => c.id)).toEqual([later.id]);
  });
});

describe('bộ thẻ', () => {
  test('listDecks đếm thẻ chưa xoá, bộ mặc định đứng đầu; tên rỗng hoặc quá dài bị từ chối', async () => {
    const d = await store.createDeck('Báo');
    await addCard(); await addCard({ deleted_at: 3 }); await addCard({ deck_id: d.id });
    const decks = await store.listDecks();
    expect(decks.map((x) => [x.name, x.count])).toEqual([['Chung', 1], ['Báo', 1]]);
    await expect(store.createDeck('   ')).rejects.toThrow();
    await expect(store.renameDeck(d.id, 'x'.repeat(201))).rejects.toThrow();
    await store.renameDeck(d.id, 'Đọc báo');
    expect((await db.decks.get(d.id))!.name).toBe('Đọc báo');
  });
  test('xoá bộ có thẻ: chuyển thẻ hoặc xoá cả thẻ; thiếu lựa chọn thì từ chối; bộ mặc định không xoá được', async () => {
    const d = await store.createDeck('Tạm');
    const dest = await store.createDeck('Đích');
    const c = await addCard({ deck_id: d.id });
    await expect(store.deleteDeck(d.id)).rejects.toThrow();
    await expect(store.deleteDeck(DECK, { deleteCards: true })).rejects.toThrow(/mặc định/i);
    await expect(store.deleteDeck(d.id, { moveTo: d.id })).rejects.toThrow();
    await db.outbox.clear();
    await store.deleteDeck(d.id, { moveTo: dest.id });
    expect((await db.cards.get(c.id))!.deck_id).toBe(dest.id);
    expect((await db.decks.get(d.id))!.deleted_at).not.toBeNull();
    expect((await outboxKeys()).sort()).toEqual([`cards:${c.id}`, `decks:${d.id}`].sort());
    const d3 = await store.createDeck('Xoá hết');
    const c3 = await addCard({ deck_id: d3.id });
    await store.deleteDeck(d3.id, { deleteCards: true });
    expect((await db.cards.get(c3.id))!.deleted_at).not.toBeNull();
  });
  test('bộ rỗng xoá thẳng', async () => {
    const d = await store.createDeck('Rỗng');
    await store.deleteDeck(d.id);
    expect((await db.decks.get(d.id))!.deleted_at).not.toBeNull();
  });
});

describe('tag', () => {
  test('listTags đếm đúng, bỏ tag rỗng và trùng trong một thẻ', async () => {
    await addCard({ tags: 'a, b,, a' }); await addCard({ tags: 'b' }); await addCard({ tags: '' });
    expect(await store.listTags()).toEqual([{ tag: 'a', count: 1 }, { tag: 'b', count: 2 }]);
  });
  test('renameTag sửa mọi thẻ chứa tag và gộp khi thẻ đã có tag đích; mỗi thẻ đổi vào outbox', async () => {
    const x = await addCard({ tags: 'a' }); const y = await addCard({ tags: 'a, b' }); const z = await addCard({ tags: 'c' });
    await store.renameTag('a', 'b');
    expect((await db.cards.get(x.id))!.tags).toBe('b');
    expect((await db.cards.get(y.id))!.tags).toBe('b');
    expect((await db.cards.get(z.id))!.tags).toBe('c');
    expect((await outboxKeys()).sort()).toEqual([`cards:${x.id}`, `cards:${y.id}`].sort());
    await expect(store.renameTag('b', 'có,phẩy')).rejects.toThrow();
  });
  test('deleteTag gỡ khỏi mọi thẻ', async () => {
    const x = await addCard({ tags: 'a, b' });
    await store.deleteTag('a');
    expect((await db.cards.get(x.id))!.tags).toBe('b');
  });
});

describe('nhập hàng loạt', () => {
  const row = (word: string, meanings: string[] = ['bờ sông'], over: Partial<ImportRow> = {}): ImportRow => ({
    line: 1, word, meanings, ipa: '', example: '', source_sentence: '', sentence_vi: '', source_url: '', tags: '', ...over });
  const run = (rows: ImportRow[], onDuplicate: 'skip' | 'merge' | 'new' = 'skip', deckId = DECK) => store.importCards(rows, { deckId, onDuplicate });
  const meaningsOf = async (id: string) => JSON.parse((await db.cards.get(id))!.meaning_vi);

  test('tạo thẻ mới', async () => {
    expect(await run([row('Bank')])).toEqual({ created: 1, merged: 0, skipped: 0, errors: [] });
    const [c] = await db.cards.toArray();
    expect(c).toMatchObject({ word: 'Bank', lemma: 'bank', meaning_source: 'import', deck_id: DECK });
    expect((await db.reviewStates.get(c.id))!.reps).toBe(0);
    expect(await outboxKeys()).toEqual(expect.arrayContaining([`cards:${c.id}`, `review_states:${c.id}`]));
  });
  test('skip', async () => {
    await addCard({ word: 'Bank' });
    expect(await run([row('bank')])).toMatchObject({ created: 0, skipped: 1 });
    expect(await db.cards.count()).toBe(1);
  });
  test('merge', async () => {
    const old = await addCard({ meaning_vi: '["bờ sông"]', tags: 'x' });
    expect(await run([row('bank', ['Bờ sông', 'ngân hàng'])], 'merge')).toMatchObject({ merged: 1, created: 0 });
    expect(await meaningsOf(old.id)).toEqual(['bờ sông', 'ngân hàng']);
    const after = (await db.cards.get(old.id))!;
    expect(after).toMatchObject({ tags: 'x', ipa: '/bæŋk/' });
    expect(after.updated_at).toBeGreaterThan(old.updated_at);
  });
  test('merge không có gì mới', async () => {
    const old = await addCard({ meaning_vi: '["bờ sông"]' });
    expect(await run([row('bank')], 'merge')).toMatchObject({ merged: 0, skipped: 1 });
    expect(await db.cards.get(old.id)).toEqual(old);
  });
  test('merge nhiều thẻ trùng thì ghép vào thẻ mới nhất', async () => {
    const older = await addCard({ meaning_vi: '["a"]', updated_at: 1 });
    const newer = await addCard({ meaning_vi: '["b"]', updated_at: 5 });
    await run([row('bank', ['c'])], 'merge');
    expect(await meaningsOf(newer.id)).toEqual(['b', 'c']);
    expect(await meaningsOf(older.id)).toEqual(['a']);
  });
  test('new', async () => {
    await addCard();
    await run([row('bank')], 'new');
    expect(await db.cards.count()).toBe(2);
  });
  test('trùng trong cùng file', async () => {
    expect(await run([row('bank'), row('BANK')])).toMatchObject({ created: 1, skipped: 1 });
  });
  test('thẻ đã xoá không tính là trùng', async () => {
    await addCard({ deleted_at: 5 });
    expect(await run([row('bank')])).toMatchObject({ created: 1 });
  });
  test('dòng lỗi bị loại, dòng đúng vẫn nhập', async () => {
    const r = await run([row('ok'), row('no', [], { line: 2 }), row('x'.repeat(65), ['y'], { line: 3 })]);
    expect(r.created).toBe(1);
    expect(r.errors.map((e) => e.line)).toEqual([2, 3]);
    expect(r.errors[0].reason).toMatch(/nghĩa/);
    expect(r.errors[1].reason).toMatch(/64/);
  });
  test('quá giới hạn thì không nhập gì', async () => {
    await expect(run(Array.from({ length: 1001 }, (_, i) => row(`w${i}`)))).rejects.toThrow(/1\.000 dòng/);
    expect(await db.cards.count()).toBe(0);
  });
  test('bộ không tồn tại', async () => {
    await expect(run([row('bank')], 'skip', 'nope')).rejects.toThrow(/bộ thẻ/);
    expect(await db.cards.count()).toBe(0);
  });
});
