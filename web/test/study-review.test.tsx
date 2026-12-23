import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { schedule } from '../src/lib/schedule';
import { Review } from '../src/pages/Review';
import type { ReviewState } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

const DAY = 86_400_000;
let ctx: ReturnType<typeof makeServices>;
const at = (day: number) => new Date(2026, 11, day, 12).getTime();
async function card(id: string, dueDay: number, sentence = '') {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: sentence, source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: id, state: 2, due_at: at(dueDay), last_review_at: at(1), stability: 3, difficulty: 5, reps: 2, lapses: 0, updated_at: 1, seq: 1 });
}
const show = () => renderAt(
  <Routes><Route path="/review" element={<Review db={ctx.db} store={ctx.store} speak={vi.fn()} now={() => clock.now} />} /></Routes>,
  ctx.services, '/review');
const word = (name: string) => screen.findByRole('heading', { name });

beforeEach(async () => { clock.now = at(10); ctx = makeServices(); await seedDeck(ctx.db); });

describe('dòng lịch ôn hỏng không được làm kẹt thẻ', () => {
  test.each([
    ['difficulty 0', { difficulty: 0 }],
    ['difficulty null', { difficulty: null as unknown as number }],
    ['difficulty ngoài thang', { difficulty: 99 }],
    ['state lạ', { state: 9 }],
  ])('%s', (_name, bad) => {
    const row: ReviewState = { card_id: 'c', state: 2, due_at: at(5), last_review_at: at(5) - 5 * DAY, stability: 5, difficulty: 5, reps: 3, lapses: 1, updated_at: 1, seq: 1, ...bad };
    const next = schedule(row, 3, at(10));
    expect(next.due_at).toBeGreaterThan(at(10));
    expect([next.stability, next.difficulty, next.state].every(Number.isFinite)).toBe(true);
    expect(next).toMatchObject({ reps: 4, lapses: 1 });
  });
});

test('đọc thẻ bị lỗi: báo lỗi và Thử lại, không treo ở Đang tải', async () => {
  await card('bank', 3);
  const real = ctx.store.getCard;
  const spy = vi.spyOn(ctx.store, 'getCard').mockRejectedValueOnce(new Error('db closed'));
  show();
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  spy.mockImplementation(real);
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await word('bank')).toBeInTheDocument();
});

test('bấm lại ngay khi vừa lưu xong, trước khi màn hình kịp đổi thẻ: không chấm lần hai', async () => {
  await card('one', 3); await card('two', 4);
  let release!: () => void;
  const record = vi.spyOn(ctx.store, 'recordReview').mockImplementation(() => new Promise((r) => { release = () => r({ logId: 'l', prev: { card_id: 'one', state: 0, due_at: 0, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 0, seq: 0 } }); }));
  show();
  await word('one');
  fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
  const good = screen.getByRole('button', { name: 'Được' });
  fireEvent.click(good);
  release();
  for (let i = 0; i < 3; i++) await Promise.resolve();
  good.click();
  await word('two');
  await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
});

test('tô đúng nguyên từ, không tô chữ nằm trong từ khác', async () => {
  await card('in', 3, 'Spain is in Europe, in the south.');
  show();
  await word('in');
  const marks = [...screen.getByTestId('flashcard').querySelectorAll('mark')];
  expect(marks.map((m) => m.textContent)).toEqual(['in', 'in']);
});
