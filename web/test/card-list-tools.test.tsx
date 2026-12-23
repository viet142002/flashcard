import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Cards } from '../src/pages/Cards';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const speak = vi.fn();
const add = async (word: string, updated_at: number, due_at: number, lapses = 0) => {
  await ctx.db.cards.put({ id: word, deck_id: 'deck-chung', word, lemma: word, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at, deleted_at: null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: word, state: 2, due_at, last_review_at: 1, stability: 3, difficulty: 5, reps: 1, lapses, updated_at: 1, seq: 1 });
};
const show = () => renderAt(<Cards store={ctx.store} lookup={ctx.api.lookup} speak={speak} />, ctx.services);
const order = () => screen.getAllByRole('listitem').map((li) => li.querySelector('a')!.textContent);
const sort = (value: string) => fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value } });

beforeEach(async () => {
  speak.mockClear();
  ctx = makeServices();
  await seedDeck(ctx.db);
  await add('banana', 3, 9_000, 1);
  await add('apple', 2, 5_000, 0);
  await add('cherry', 1, 7_000, 4);
});

describe('công cụ danh sách thẻ (A5)', () => {
  test('nghe phát âm ngay trên dòng', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Nghe apple' }));
    expect(speak).toHaveBeenCalledWith('apple');
  });
  test('sắp xếp: mới sửa (mặc định), A–Z, đến hạn sớm, quên nhiều', async () => {
    show();
    await screen.findByText('banana');
    expect(order()).toEqual(['banana', 'apple', 'cherry']);
    sort('word'); expect(order()).toEqual(['apple', 'banana', 'cherry']);
    sort('due'); expect(order()).toEqual(['apple', 'cherry', 'banana']);
    sort('lapses'); expect(order()).toEqual(['cherry', 'banana', 'apple']);
  });
  test('chọn tất cả thẻ đang lọc, bấm lại thì bỏ', async () => {
    for (let i = 0; i < 25; i++) await add(`z${i}`, 0, 1);
    show();
    await screen.findByText('banana');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thao tác' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn nhiều' }));
    const all = screen.getByLabelText('Chọn tất cả 28 thẻ');
    fireEvent.click(all);
    expect(screen.getByText('Đã chọn 28')).toBeInTheDocument();
    fireEvent.click(all);
    expect(screen.queryByText(/Đã chọn/)).toBeNull();
  });
  test('nút Bộ lọc mở và đóng phần lọc trên điện thoại', async () => {
    show();
    const toggle = await screen.findByRole('button', { name: 'Bộ lọc' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });
});
