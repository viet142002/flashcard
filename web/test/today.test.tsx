import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '../src/lib/db';
import { Today } from '../src/pages/Today';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

async function card(id: string, o: { reps?: number; due?: number; deleted?: boolean } = {}) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '',
    meaning_source: 'dict', updated_at: 1, deleted_at: o.deleted ? 5 : null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: id, state: o.reps ? 2 : 0, due_at: o.due ?? at(1), last_review_at: o.reps ? at(1) : null, stability: o.reps ? 3 : 0, difficulty: o.reps ? 5 : 0, reps: o.reps ?? 0, lapses: 0, updated_at: 1, seq: 1 });
}
const show = (db: Db = ctx.db) => renderAt(<Today db={db} now={() => clock.now} />, ctx.services);

beforeEach(async () => { clock.now = at(10); ctx = makeServices(); await seedDeck(ctx.db); });

describe('recordReview', () => {
  test('ghi trạng thái mới và một log, cả hai vào outbox', async () => {
    await card('a');
    expect(await ctx.store.recordReview('a', 3)).toBeTruthy();
    const state = (await ctx.db.reviewStates.get('a'))!;
    expect(state.reps).toBe(1);
    expect(state.due_at).toBeGreaterThan(clock.now);
    expect(state.updated_at).toBeGreaterThan(1);
    const logs = await ctx.db.reviewLogs.toArray();
    expect(logs).toMatchObject([{ card_id: 'a', rating: 3, mode: 'flip', reviewed_at: clock.now }]);
    expect((await ctx.db.outbox.toArray()).map((o) => o.table).sort()).toEqual(['review_logs', 'review_states']);
  });
  test('thẻ đã xoá hoặc không tồn tại: trả false, không ghi gì', async () => {
    await card('gone', { deleted: true });
    expect(await ctx.store.recordReview('gone', 3)).toBe(false);
    expect(await ctx.store.recordReview('nothing', 3)).toBe(false);
    expect(await ctx.db.outbox.count()).toBe(0);
    expect(await ctx.db.reviewLogs.count()).toBe(0);
  });
  test('thẻ chưa có review_state thì tạo mới', async () => {
    await card('a');
    await ctx.db.reviewStates.delete('a');
    expect(await ctx.store.recordReview('a', 4)).toBeTruthy();
    expect((await ctx.db.reviewStates.get('a'))!.reps).toBe(1);
  });
});

describe('Hôm nay (A2)', () => {
  test('số thẻ đến hạn, nút Bắt đầu ôn một lần bấm, chuỗi ngày, theo bộ, ba kiểu khác', async () => {
    await card('a'); await card('b', { reps: 2, due: at(9) }); await card('later', { reps: 2, due: at(20) });
    await ctx.db.reviewLogs.put({ id: 'l', card_id: 'later', rating: 3, mode: 'flip', reviewed_at: at(9), seq: 1 });
    show();
    expect(await screen.findByText('2 thẻ đến hạn')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bắt đầu ôn' })).toHaveAttribute('href', '/review');
    expect(screen.getByText('Chuỗi 1 ngày')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Chung.*2 thẻ/ })).toBeInTheDocument();
    expect(screen.queryByText(/sắp có/i)).toBeNull();
  });
  test('chưa có thẻ nào: hướng dẫn cài extension hoặc thêm tay', async () => {
    show();
    expect(await screen.findByText(/chưa có thẻ nào/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /thêm thẻ/i })).toHaveAttribute('href', '/cards');
  });
  test('ôn xong hết: báo thời điểm thẻ kế tiếp; chuỗi ngày hiện cả khi 0', async () => {
    await card('later', { reps: 2, due: at(20, 9) });
    show();
    expect(await screen.findByText('Đã ôn xong hôm nay')).toBeInTheDocument();
    expect(screen.getByText(/thẻ tiếp theo đến hạn/i)).toHaveTextContent('2026');
    expect(screen.getByText('Chuỗi 0 ngày')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bắt đầu ôn' })).toBeNull();
  });
  test('lỗi đọc dữ liệu: trạng thái lỗi, Thử lại đọc lại', async () => {
    await card('a');
    let broken = true;
    const flaky = new Proxy(ctx.db, { get: (t, p) => { if (broken && p === 'cards') throw new Error('boom'); return Reflect.get(t, p); } });
    show(flaky);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('1 thẻ đến hạn')).toBeInTheDocument();
  });
});

describe('tự cập nhật', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); });
  afterEach(() => { vi.useRealTimers(); });
  test('qua thời điểm đến hạn thì số trên màn đổi trong vòng 60 giây', async () => {
    clock.now = at(10, 23);
    await card('tomorrow', { reps: 1, due: at(11, 10) });
    show();
    expect(await screen.findByText('Đã ôn xong hôm nay')).toBeInTheDocument();
    clock.now = at(11, 0);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    await waitFor(() => expect(screen.getByText('1 thẻ đến hạn')).toBeInTheDocument());
  });
});

test('recordReview ghi đúng mode vào log và outbox', async () => {
  await card('a');
  await ctx.store.recordReview('a', 1, 'listen');
  expect((await ctx.db.reviewLogs.toArray())[0]!.mode).toBe('listen');
  expect((await ctx.db.outbox.toArray()).find((o) => o.table === 'review_logs')!.row.mode).toBe('listen');
});
