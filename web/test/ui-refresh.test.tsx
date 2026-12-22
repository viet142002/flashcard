import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { splitWord } from '../src/lib/answer';
import { dueLabel } from '../src/lib/schedule';
import { todayPlan } from '../src/lib/study';
import { Cards } from '../src/pages/Cards';
import { Review } from '../src/pages/Review';
import { Settings } from '../src/pages/Settings';
import { Today } from '../src/pages/Today';
import { makeServices, renderAt, seedDeck } from './helpers';

const NOW = new Date(2026, 11, 22, 12).getTime();
const DAY = 86_400_000;
let ctx: ReturnType<typeof makeServices>;
beforeEach(async () => { ctx = makeServices(); await seedDeck(ctx.db); });

const card = (id: string, word: string, sentence = '') => ctx.db.cards.put({ id, deck_id: 'deck-chung', word, lemma: word, meaning_vi: '["bờ sông"]', ipa: '', example: '',
  source_sentence: sentence, source_url: '', tags: '', meaning_source: 'ai', updated_at: 1, deleted_at: null, seq: 1 });

describe('nhãn đến hạn', () => {
  test('quá hạn ghi Đến hạn, chưa tới hạn ghi ngày, chưa ôn ghi Mới', () => {
    expect(dueLabel({ reps: 1, due_at: NOW - DAY }, NOW)).toBe('Đến hạn');
    expect(dueLabel({ reps: 1, due_at: NOW + DAY }, NOW)).toBe(`Ôn tới ${new Date(NOW + DAY).toLocaleDateString('vi-VN')}`);
    expect(dueLabel({ reps: 0, due_at: NOW }, NOW)).toBe('Mới');
    expect(dueLabel(undefined, NOW)).toBe('Mới');
  });
});

test('splitWord marks whole words only, whatever the case', () => {
  expect(splitWord('Bank on the riverbank, the bank.', 'bank')).toEqual([
    { text: 'Bank', hit: true }, { text: ' on the riverbank, the ', hit: false }, { text: 'bank', hit: true }, { text: '.', hit: false },
  ]);
  expect(splitWord('no match', 'bank')).toEqual([{ text: 'no match', hit: false }]);
});

describe('Hôm nay', () => {
  test('mở đầu bằng câu gốc đã che từ; bộ bấm được; 7 ngày gần nhất', async () => {
    await card('a', 'bank', 'We sat on the river bank.');
    await ctx.db.reviewLogs.put({ id: 'l', card_id: 'x', rating: 3, mode: 'flip', reviewed_at: NOW - DAY, seq: 1 });
    const plan = await todayPlan(ctx.db, NOW);
    expect(plan.hero).toEqual({ sentence: 'We sat on the river bank.', word: 'bank' });
    expect(plan.week).toEqual([false, false, false, false, false, true, false]);
    renderAt(<Today db={ctx.db} now={() => NOW} />, ctx.services);
    expect(await screen.findByTestId('hero')).toHaveTextContent('We sat on the river ___.');
    expect(screen.getByRole('link', { name: 'Chung: 1' })).toHaveAttribute('href', '/cards');
  });
  test('không có câu chứa từ thì không có câu mở đầu', async () => {
    await card('a', 'bank', 'Nothing here.');
    expect((await todayPlan(ctx.db, NOW)).hero).toBeNull();
  });
});

test('mở Thẻ từ một bộ thì lọc sẵn bộ đó', async () => {
  await seedDeck(ctx.db, 'd2', 'IELTS', 0);
  await card('a', 'bank');
  renderAt(<Cards store={ctx.store} lookup={ctx.api.lookup} />, ctx.services, '/cards', { deckId: 'd2' });
  expect(await screen.findByText('Không có thẻ khớp.')).toBeInTheDocument();
});

test('kết quả phiên ôn hiện nghĩa và câu của từ đã quên', async () => {
  await card('a', 'bank', 'We sat on the river bank.');
  renderAt(<Review db={ctx.db} store={ctx.store} speak={vi.fn()} now={() => NOW} />, ctx.services);
  fireEvent.click(await screen.findByRole('button', { name: 'Hiện đáp án' }));
  fireEvent.click(screen.getByRole('button', { name: 'Quên' }));
  expect(await screen.findByText('Kết quả phiên ôn')).toBeInTheDocument();
  expect(screen.getByText('bờ sông')).toBeInTheDocument();
  expect(screen.getByTestId('forgotten')).toHaveTextContent('We sat on the river bank.');
});

test('lượt AI tải lỗi thì có Thử lại', async () => {
  vi.mocked(ctx.api.summary).mockResolvedValueOnce({ ok: false, error: 'offline' });
  renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={vi.fn()} />, ctx.services);
  fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(screen.getByText('Đã dùng 0, còn 50.')).toBeInTheDocument());
});

test('trang quyền riêng tư mở được khi chưa đăng nhập', async () => {
  ctx = makeServices({ token: null });
  renderAt(<AppRoutes />, ctx.services, '/privacy');
  expect(await screen.findByRole('heading', { name: 'Quyền riêng tư' })).toBeInTheDocument();
});

test('mỗi mục điều hướng có biểu tượng và giữ nguyên tên', async () => {
  renderAt(<AppRoutes />, ctx.services, '/');
  for (const name of ['Hôm nay', 'Thẻ', 'Gõ chữ', 'Cài đặt']) {
    const link = await screen.findByRole('link', { name });
    expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  }
});
