import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test } from 'vitest';
import { loadStats } from '../src/lib/stats';
import { todayPlan } from '../src/lib/study';
import { CardDetail } from '../src/pages/CardDetail';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const at = (day: number) => new Date(2026, 11, day, 12).getTime();
async function card(id: string, tags = '', reps = 2) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: '["n"]', ipa: '', example: '', source_sentence: '', source_url: '', tags, meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
  if (reps) await ctx.db.reviewStates.put({ card_id: id, state: 2, due_at: at(5), last_review_at: at(1), stability: 3, difficulty: 5, reps, lapses: 0, updated_at: 1, seq: 1 });
}
beforeEach(async () => { clock.now = at(10); ctx = makeServices(); await seedDeck(ctx.db); });

describe('thẻ đã thuộc (FR-32)', () => {
  test('không vào hàng ôn, thẻ mới, lọc đến hạn hay dự báo; vẫn còn trong danh sách', async () => {
    await card('due'); await card('known', 'a, đã thuộc'); await card('fresh', '', 0); await card('knownfresh', 'đã thuộc', 0);
    const plan = await todayPlan(ctx.db, clock.now);
    expect(plan.queue).toEqual(['due', 'fresh']);
    expect(plan.totalCards).toBe(4);
    expect((await ctx.store.listCards({ status: 'due' })).map((c) => c.id)).toEqual(['due']);
    expect((await ctx.store.listCards({ status: 'new' })).map((c) => c.id)).toEqual(['fresh']);
    expect(await ctx.store.listCards({})).toHaveLength(4);
    expect((await loadStats(ctx.db, clock.now)).forecast[0]!.count).toBe(1);
  });
  test('nút ở chi tiết thẻ lưu ngay, giữ tag khác; Học lại đưa về lịch cũ', async () => {
    await card('bank', 'news');
    renderAt(<Routes><Route path="/cards/:id" element={<CardDetail store={ctx.store} speak={() => {}} openUrl={() => {}} />} /></Routes>, ctx.services, '/cards/bank');
    fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã thuộc' }));
    await waitFor(async () => expect((await ctx.db.cards.get('bank'))!.tags).toBe('news, đã thuộc'));
    expect(await screen.findByText('Đã thuộc, không ôn nữa')).toBeInTheDocument();
    expect((screen.getByLabelText('Tag') as HTMLInputElement).value).toBe('news, đã thuộc');
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Học lại' }));
    await waitFor(async () => expect((await ctx.db.cards.get('bank'))!.tags).toBe('news'));
    expect((await ctx.db.reviewStates.get('bank'))!.due_at).toBe(at(5));
    expect(await ctx.db.outbox.get(['cards', 'bank'])).toBeTruthy();
  });
});
