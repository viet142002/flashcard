import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { loadStats } from '../src/lib/stats';
import { Today } from '../src/pages/Today';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const at = (day: number) => new Date(2026, 11, day, 12).getTime();
const NOW = at(23); // a Wednesday
let n = 0;

async function card(id: string, dueDay: number, lapses = 0, deleted: number | null = null) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: deleted, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: id, state: 2, due_at: at(dueDay), last_review_at: at(1), stability: 3, difficulty: 5, reps: 2, lapses, updated_at: 1, seq: 1 });
}
const log = (card_id: string, day: number, rating: number) => ctx.db.reviewLogs.put({ id: `l${n++}`, card_id, rating, mode: 'flip', reviewed_at: at(day), seq: 1 });

beforeEach(async () => { ctx = makeServices(); await seedDeck(ctx.db); });

describe('thống kê (FR-24)', () => {
  test('tỉ lệ nhớ 30 ngày không tính lần học đầu tiên của thẻ', async () => {
    await card('a', 30);
    await log('a', 1, 1); await log('a', 5, 3); await log('a', 10, 4); await log('a', 20, 1);
    expect((await loadStats(ctx.db, NOW)).retention).toEqual({ percent: 67, reviews: 3 });
  });
  test('chưa ôn lại lần nào thì chưa có tỉ lệ', async () => {
    await card('a', 30); await log('a', 20, 3);
    expect((await loadStats(ctx.db, NOW)).retention).toBeNull();
  });
  test('lịch 12 tuần bắt đầu từ thứ Hai, kết thúc hôm nay, đếm theo ngày', async () => {
    await log('a', 23, 3); await log('a', 23, 3); await log('a', 22, 3);
    const { days } = await loadStats(ctx.db, NOW);
    expect(days).toHaveLength(11 * 7 + 3);
    expect(new Date(days[0]!.at).getDay()).toBe(1);
    expect(days.slice(-3).map((d) => d.count)).toEqual([0, 1, 2]);
  });
  test('dự báo 7 ngày: hôm nay gồm cả thẻ quá hạn; bỏ thẻ đã xoá và thẻ mới', async () => {
    await card('late', 1); await card('today', 23); await card('tomorrow', 24); await card('far', 31); await card('gone', 23, 0, 5);
    expect((await loadStats(ctx.db, NOW)).forecast.map((d) => d.count)).toEqual([2, 1, 0, 0, 0, 0, 0]);
  });
  test('từ hay quên: nhiều lần quên nhất trước, tối đa 5', async () => {
    for (let i = 0; i < 7; i++) await card(`w${i}`, 30, i);
    expect((await loadStats(ctx.db, NOW)).leeches.map((c) => [c.word, c.lapses])).toEqual([['w6', 6], ['w5', 5], ['w4', 4], ['w3', 3], ['w2', 2]]);
  });
  test('màn Hôm nay hiện thống kê kèm số đọc được, không chỉ bằng màu', async () => {
    await card('a', 24, 3); await log('a', 1, 3); await log('a', 23, 3);
    renderAt(<Today db={ctx.db} now={() => NOW} />, ctx.services);
    const stats = within(await screen.findByRole('region', { name: 'Thống kê' }));
    expect(stats.getByText('100%')).toBeInTheDocument();
    expect(stats.getByRole('img', { name: 'Đã ôn 2 lượt trong 12 tuần qua' })).toBeInTheDocument();
    expect(stats.getByRole('link', { name: 'a' })).toHaveAttribute('href', '/cards/a');
    expect(stats.getByText('Quên 3 lần')).toBeInTheDocument();
  });
});
