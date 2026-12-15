import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { intervalLabel } from '../src/lib/schedule';
import { Review } from '../src/pages/Review';
import { Today } from '../src/pages/Today';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

const DAY = 86_400_000;
let ctx: ReturnType<typeof makeServices>;
async function newCard(id: string) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: id, state: 0, due_at: 1, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 1, seq: 1 });
}
beforeEach(async () => { clock.now = new Date(2026, 11, 10, 12).getTime(); ctx = makeServices(); await seedDeck(ctx.db); });

test('intervalLabel: ngày, tháng, năm', () => {
  expect(intervalLabel(0.4 * DAY)).toBe('1 ngày');
  expect(intervalLabel(3 * DAY)).toBe('3 ngày');
  expect(intervalLabel(29 * DAY)).toBe('29 ngày');
  expect(intervalLabel(75 * DAY)).toBe('3 tháng');
  expect(intervalLabel(800 * DAY)).toBe('2 năm');
});

describe('nút chấm', () => {
  test('mỗi nút có phím tắt, thời gian tới lần ôn sau và màu riêng; tên nút không đổi', async () => {
    await newCard('bank');
    renderAt(<Routes><Route path="/review" element={<Review db={ctx.db} store={ctx.store} speak={vi.fn()} now={() => clock.now} />} /></Routes>, ctx.services, '/review');
    await screen.findByRole('heading', { name: 'bank' });
    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
    const buttons = ['Quên', 'Khó', 'Được', 'Dễ'].map((name) => screen.getByRole('button', { name }));
    buttons.forEach((b, i) => {
      expect(b).toHaveAttribute('aria-keyshortcuts', String(i + 1));
      expect(b).toHaveClass(`rate-${i + 1}`);
      expect(b.querySelector('kbd')!.textContent).toBe(String(i + 1));
    });
    const intervals = await Promise.all(buttons.map(async (b) => b.querySelector('small')!.textContent));
    expect(intervals[0]).toBe('1 ngày');
    expect(intervals[3]).toBe('8 ngày');
  });
});

describe('Hôm nay: ba kiểu học', () => {
  const stub = () => vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: vi.fn(), cancel: vi.fn() });
  const show = () => renderAt(<Today db={ctx.db} now={() => clock.now} />, ctx.services);
  const link = (name: string) => screen.getByRole('link', { name });
  const four = async () => {
    for (const id of ['a', 'b', 'c', 'd']) { await newCard(id); await ctx.db.cards.update(id, { meaning_vi: JSON.stringify([id]) }); }
  };
  afterEach(() => vi.unstubAllGlobals());

  test('ba liên kết vào ba kiểu', async () => {
    stub(); await four(); show();
    await screen.findByRole('link', { name: 'Gõ từ' });
    expect(link('Gõ từ')).toHaveAttribute('href', '/review/type');
    expect(link('Trắc nghiệm')).toHaveAttribute('href', '/review/choice');
    expect(link('Nghe')).toHaveAttribute('href', '/review/listen');
  });
  test('chưa đủ 4 nghĩa thì khoá Trắc nghiệm và nói lý do', async () => {
    stub(); await newCard('a'); show();
    expect(await screen.findByRole('button', { name: 'Trắc nghiệm' })).toBeDisabled();
    expect(screen.getByText('Cần ít nhất 4 thẻ có nghĩa khác nhau')).toBeInTheDocument();
  });
  test('không có giọng đọc thì khoá Nghe và nói lý do', async () => {
    vi.stubGlobal('speechSynthesis', undefined); await newCard('a'); show();
    expect(await screen.findByRole('button', { name: 'Nghe' })).toBeDisabled();
    expect(screen.getByText('Trình duyệt này không đọc được giọng nói.')).toBeInTheDocument();
  });
  test('đã ôn xong vẫn vào luyện được', async () => {
    stub(); await four();
    for (const id of ['a', 'b', 'c', 'd']) await ctx.db.reviewStates.update(id, { reps: 2, due_at: clock.now + 30 * 86_400_000 });
    show();
    expect(await screen.findByText('Luyện tập (không đổi lịch)')).toBeInTheDocument();
    expect(link('Gõ từ')).toHaveAttribute('href', '/review/type');
  });
});

describe('nhãn mất mạng', () => {
  test('mất mạng: nhãn được đánh dấu để hiện cả trên điện thoại', async () => {
    const offline = makeServices({ status: { running: false, last: { ok: false, error: 'offline' } } });
    renderAt(<AppRoutes />, offline.services, '/');
    expect(await screen.findByText('Mất mạng, sẽ đồng bộ sau')).toHaveClass('problem');
  });
  test('đồng bộ tốt: không đánh dấu', async () => {
    const ok = makeServices({ status: { running: false, last: { ok: true, pushed: 0, pulled: 0 } } });
    renderAt(<AppRoutes />, ok.services, '/');
    expect(await screen.findByText('Đã đồng bộ')).not.toHaveClass('problem');
  });
});
