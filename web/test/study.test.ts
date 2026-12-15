import { beforeEach, describe, expect, test } from 'vitest';
import { Db } from '../src/lib/db';
import { NEW_PER_DAY, streakDays, todayPlan } from '../src/lib/study';

let db: Db;
let n = 0;
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime(); // local time, December 2026
const NOW = at(10);

beforeEach(async () => {
  db = new Db(`study-${++n}`);
  await db.decks.bulkPut([
    { id: 'd1', name: 'Chung', is_default: 1, updated_at: 1, deleted_at: null, seq: 1 },
    { id: 'd2', name: 'Báo', is_default: 0, updated_at: 1, deleted_at: null, seq: 1 },
  ]);
});

async function card(id: string, o: { reps?: number; due?: number; deck?: string; deleted?: boolean; updated?: number } = {}) {
  await db.cards.put({ id, deck_id: o.deck ?? 'd1', word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '',
    meaning_source: 'dict', updated_at: o.updated ?? 1, deleted_at: o.deleted ? 5 : null, seq: 1 });
  await db.reviewStates.put({ card_id: id, state: o.reps ? 2 : 0, due_at: o.due ?? at(1), last_review_at: o.reps ? at(1) : null, stability: o.reps ? 3 : 0, difficulty: o.reps ? 5 : 0, reps: o.reps ?? 0, lapses: 0, updated_at: 1, seq: 1 });
}
const log = (cardId: string, when: number) => db.reviewLogs.put({ id: `${cardId}-${when}`, card_id: cardId, rating: 3, mode: 'flip', reviewed_at: when, seq: 1 });
const pad = (i: number) => String(i).padStart(3, '0');

describe('todayPlan', () => {
  test('ôn lại: mọi thẻ đến hạn trước nửa đêm tối nay, kể cả hàng trăm; ngày mai thì không', async () => {
    for (let i = 0; i < 150; i++) await card(`r${pad(i)}`, { reps: 2, due: at(9) });
    await card('tonight', { reps: 2, due: at(10, 23) });
    await card('tomorrow', { reps: 2, due: at(11, 0) });
    const p = await todayPlan(db, NOW);
    expect(p.reviews).toBe(151);
    expect(p.queue).toContain('tonight');
    expect(p.queue).not.toContain('tomorrow');
  });
  test('thẻ mới: tối đa 20, lưu lâu nhất trước', async () => {
    for (let i = 0; i < 30; i++) await card(`n${pad(i)}`, { updated: 100 + i, due: at(1) + i });
    const p = await todayPlan(db, NOW);
    expect(NEW_PER_DAY).toBe(20);
    expect(p.fresh).toBe(20);
    expect(p.queue[0]).toBe('n000');
    expect(p.queue).not.toContain('n025');
  });
  test('thẻ mới đã học hôm nay trừ vào hạn mức; học hôm qua thì không; qua nửa đêm đếm lại', async () => {
    for (let i = 0; i < 30; i++) await card(`n${pad(i)}`);
    for (let i = 0; i < 5; i++) { await card(`done${i}`, { reps: 1, due: at(15) }); await log(`done${i}`, at(10, 8)); }
    await card('old', { reps: 2, due: at(15) }); await log('old', at(9)); await log('old', at(10, 8)); // first review was yesterday
    expect((await todayPlan(db, NOW)).fresh).toBe(15);
    expect((await todayPlan(db, at(11, 0))).fresh).toBe(20);
    for (let i = 5; i < 20; i++) { await card(`done${i}`, { reps: 1, due: at(15) }); await log(`done${i}`, at(10, 9)); }
    expect((await todayPlan(db, NOW)).fresh).toBe(0);
  });
  test('thẻ đã xoá và review_state mồ côi bị bỏ qua', async () => {
    await card('gone', { reps: 1, due: at(9), deleted: true });
    await db.reviewStates.put({ card_id: 'orphan', state: 2, due_at: at(9), last_review_at: at(1), stability: 1, difficulty: 1, reps: 1, lapses: 0, updated_at: 1, seq: 1 });
    expect((await todayPlan(db, NOW)).queue).toEqual([]);
  });
  test('thứ tự: ôn lại (đến hạn lâu nhất trước) rồi mới; số theo bộ khớp hàng đợi', async () => {
    await card('new1', { deck: 'd2' });
    await card('late', { reps: 1, due: at(5) });
    await card('later', { reps: 1, due: at(8), deck: 'd2' });
    const p = await todayPlan(db, NOW);
    expect(p.queue).toEqual(['late', 'later', 'new1']);
    expect(p.byDeck).toEqual([{ deckId: 'd2', name: 'Báo', count: 2 }, { deckId: 'd1', name: 'Chung', count: 1 }]);
    expect(p.totalCards).toBe(3);
  });
  test('nextDueAt là hạn sớm nhất sau hôm nay', async () => {
    expect((await todayPlan(db, NOW)).nextDueAt).toBeNull();
    await card('a', { reps: 1, due: at(14) });
    await card('b', { reps: 1, due: at(12) });
    await card('x', { reps: 1, due: at(11), deleted: true });
    expect((await todayPlan(db, NOW)).nextDueAt).toBe(at(12));
  });
});

describe('streakDays', () => {
  test.each([
    ['không có lượt ôn', [], 0],
    ['chỉ hôm nay', [at(10, 1)], 1],
    ['ba ngày liền', [at(10), at(9), at(8)], 3],
    ['hôm nay chưa ôn vẫn giữ chuỗi đến hôm qua', [at(9), at(8)], 2],
    ['cách một ngày thì đứt', [at(10), at(8), at(7)], 1],
    ['nghỉ hai ngày', [at(8)], 0],
    ['nhiều lượt một ngày tính một', [at(10, 1), at(10, 2), at(10, 23), at(9, 0)], 2],
  ] as [string, number[], number][])('%s', (_name, times, expected) => {
    expect(streakDays(times, NOW)).toBe(expected);
  });
});

test('choiceReady: cần 4 nghĩa đầu khác nhau, thẻ đã xoá không tính', async () => {
  const meaning = (id: string, m: string) => db.cards.update(id, { meaning_vi: JSON.stringify([m]) });
  for (const id of ['a', 'b', 'c']) { await card(id); await meaning(id, id); }
  await card('gone', { deleted: true }); await meaning('gone', 'khác');
  expect((await todayPlan(db, NOW)).choiceReady).toBe(false);
  await card('d'); await meaning('d', 'd');
  expect((await todayPlan(db, NOW)).choiceReady).toBe(true);
});
