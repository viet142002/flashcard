import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Cards } from '../src/pages/Cards';
import { Review } from '../src/pages/Review';
import type { Card } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const at = (day: number) => new Date(2026, 11, day, 12).getTime();

async function card(id: string, dueDay: number, over: Partial<Card> = {}) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: `["nghĩa ${id}"]`, ipa: '', example: '', source_sentence: '',
    source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over });
  await ctx.db.reviewStates.put({ card_id: id, state: 2, due_at: at(dueDay), last_review_at: at(1), stability: 3, difficulty: 5, reps: 2, lapses: 0, updated_at: 1, seq: 1 });
}
const show = (path = '/review') => renderAt(
  <Routes><Route path="/review" element={<Review db={ctx.db} store={ctx.store} speak={vi.fn()} now={() => clock.now} />} /></Routes>, ctx.services, path);
const word = (name: string) => screen.findByRole('heading', { name });
const flip = () => fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
const rate = (label: string) => fireEvent.click(screen.getByRole('button', { name: label }));
const undoButton = () => screen.queryByRole('button', { name: 'Hoàn tác lần chấm' });

beforeEach(async () => { clock.now = at(10); ctx = makeServices(); await seedDeck(ctx.db); await seedDeck(ctx.db, 'd2', 'IT', 0); });

describe('mặt hỏi (A3)', () => {
  test('câu gốc hiện đủ, từ đang học được tô', async () => {
    await card('bank', 5, { source_sentence: 'We sat on the Bank of the river.' });
    show();
    await word('bank');
    expect(screen.getByText('Bank').tagName).toBe('MARK');
    expect(screen.getByTestId('flashcard')).toHaveTextContent('We sat on the Bank of the river.');
  });
});

describe('ôn theo bộ hoặc tag (FR-22)', () => {
  test('?deck= chỉ lấy thẻ đến hạn của bộ đó và ghi rõ đang ôn gì', async () => {
    await card('one', 3); await card('two', 4, { deck_id: 'd2' });
    show('/review?deck=d2');
    await word('two');
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('Bộ: IT')).toBeInTheDocument();
  });
  test('?tag= chỉ lấy thẻ có tag đó', async () => {
    await card('one', 3, { tags: 'news' }); await card('two', 4, { tags: 'it' });
    show('/review?tag=it');
    await word('two');
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('Tag: it')).toBeInTheDocument();
  });
  test('không có thẻ đến hạn trong bộ: luyện cả bộ, không đổi lịch', async () => {
    await card('one', 3); await card('two', 25, { deck_id: 'd2' });
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('/review?deck=d2');
    await word('two');
    expect(screen.getByText('Luyện tập, không đổi lịch ôn')).toBeInTheDocument();
    flip(); rate('Tiếp');
    await screen.findByRole('heading', { name: 'Kết quả phiên ôn' });
    expect(record).not.toHaveBeenCalled();
  });
  test('giới hạn 20 thẻ mới tính chung, không bị bộ khác chiếm mất', async () => {
    for (let i = 0; i < 25; i++) await ctx.db.cards.put({ id: `n${i}`, deck_id: 'deck-chung', word: `n${i}`, lemma: `n${i}`, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: i, deleted_at: null, seq: 1 });
    await ctx.db.cards.put({ id: 'last', deck_id: 'd2', word: 'last', lemma: 'last', meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 99, deleted_at: null, seq: 1 });
    show('/review?deck=d2');
    await word('last');
    expect(screen.queryByText('Luyện tập, không đổi lịch ôn')).toBeNull();
  });
  test('trang Thẻ đang lọc theo bộ hoặc tag thì có nút ôn đúng phần đó', async () => {
    await card('one', 3, { deck_id: 'd2', tags: 'it' });
    renderAt(<Cards store={ctx.store} lookup={ctx.api.lookup} />, ctx.services, '/cards');
    await screen.findByText('one');
    expect(screen.queryByRole('link', { name: 'Ôn phần đang lọc' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Bộ'), { target: { value: 'd2' } });
    expect(screen.getByRole('link', { name: 'Ôn phần đang lọc' })).toHaveAttribute('href', '/review?deck=d2');
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'it' } });
    expect(screen.getByRole('link', { name: 'Ôn phần đang lọc' })).toHaveAttribute('href', '/review?deck=d2&tag=it');
    // The review cannot follow the search box or the status filter, so it is not offered then.
    fireEvent.change(screen.getByLabelText('Tìm từ hoặc nghĩa'), { target: { value: 'one' } });
    expect(screen.queryByRole('link', { name: 'Ôn phần đang lọc' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Tìm từ hoặc nghĩa'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'due' } });
    expect(screen.queryByRole('link', { name: 'Ôn phần đang lọc' })).toBeNull();
  });
});

describe('hoàn tác lần chấm (FR-23)', () => {
  test('quay lại thẻ vừa chấm, đáp án đã mở; lịch và lịch sử trở về như cũ', async () => {
    await card('one', 3); await card('two', 4);
    const before = (await ctx.db.reviewStates.get('one'))!;
    show();
    await word('one');
    expect(undoButton()).toBeNull();
    flip(); rate('Dễ');
    await word('two');
    fireEvent.click(undoButton()!);
    await word('one');
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quên' })).toBeInTheDocument();
    const after = (await ctx.db.reviewStates.get('one'))!;
    expect(after).toMatchObject({ due_at: before.due_at, reps: before.reps, stability: before.stability });
    expect(after.updated_at).toBeGreaterThan(before.updated_at);
    expect(await ctx.db.reviewLogs.count()).toBe(0);
    expect((await ctx.db.outbox.toArray()).map((o) => o.table)).toEqual(['review_states']);
    expect(undoButton()).toBeNull(); // one step only
    rate('Được');
    await word('two');
    expect(await ctx.db.reviewLogs.count()).toBe(1);
  });
  test('phím Z hoàn tác cả thẻ cuối từ màn kết quả, không tính trùng', async () => {
    await card('one', 3);
    show();
    await word('one'); flip(); rate('Quên');
    await screen.findByRole('heading', { name: 'Kết quả phiên ôn' });
    // The key handler is swapped in an effect, a beat after the heading shows: press until it takes.
    await waitFor(() => { fireEvent.keyDown(window, { key: 'z' }); expect(screen.getByRole('heading', { name: 'one' })).toBeInTheDocument(); });
    rate('Được');
    await screen.findByRole('heading', { name: 'Kết quả phiên ôn' });
    await waitFor(() => expect(screen.getByText('Đã ôn 1 thẻ, đúng 100%')).toBeInTheDocument());
  });
});
