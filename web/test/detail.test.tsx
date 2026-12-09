import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Link, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { speak } from '../src/lib/speech';
import { Cards } from '../src/pages/Cards';
import { CardDetail } from '../src/pages/CardDetail';
import type { Card } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const speakSpy = vi.fn();
const openUrl = vi.fn();

const card = (over: Partial<Card> = {}): Card => ({
  id: 'c1', deck_id: 'deck-chung', word: 'bank', lemma: 'bank', meaning_vi: '["bờ sông","ngân hàng"]', ipa: '/bæŋk/', example: 'On the bank.',
  source_sentence: 'We sat on the bank.', source_url: 'https://a.test/p', tags: 'news, it', meaning_source: 'ai', updated_at: 10, deleted_at: null, seq: 1, ...over });
const seedCard = async (over: Partial<Card> = {}, reps = 4, lapses = 1, dueAt = Date.UTC(2027, 0, 15)) => {
  await ctx.db.cards.put(card(over));
  await ctx.db.reviewStates.put({ card_id: over.id ?? 'c1', state: 2, due_at: dueAt, last_review_at: 1, stability: 1, difficulty: 1, reps, lapses, updated_at: 1, seq: 1 });
};
const show = (path = '/cards/c1') => renderAt(
  <>
    <Link to="/cards">đi tới danh sách</Link>
    <Routes>
      <Route path="/cards/:id" element={<CardDetail store={ctx.store} speak={speakSpy} openUrl={openUrl} />} />
      <Route path="/cards" element={<Cards store={ctx.store} lookup={vi.fn()} undoMs={5000} />} />
    </Routes>
  </>, ctx.services, path);
const saveButton = () => screen.getByRole('button', { name: 'Lưu' });

beforeEach(async () => {
  clock.now = 1_000_000;
  speakSpy.mockClear(); openUrl.mockClear();
  ctx = makeServices();
  await seedDeck(ctx.db); await seedDeck(ctx.db, 'deck-news', 'Báo', 0);
});

describe('hiển thị và sửa', () => {
  test('đủ các ô và lịch sử ôn', async () => {
    await seedCard();
    show();
    expect(await screen.findByLabelText('Từ')).toHaveValue('bank');
    expect(screen.getByLabelText('Nghĩa 1')).toHaveValue('bờ sông');
    expect(screen.getByLabelText('Nghĩa 2')).toHaveValue('ngân hàng');
    expect(screen.getByLabelText('Phiên âm')).toHaveValue('/bæŋk/');
    expect(screen.getByLabelText('Ví dụ')).toHaveValue('On the bank.');
    expect(screen.getByLabelText('Câu gốc')).toHaveValue('We sat on the bank.');
    expect(screen.getByLabelText('Link trang')).toHaveValue('https://a.test/p');
    expect(screen.getByLabelText('Bộ')).toHaveValue('deck-chung');
    expect(screen.getByLabelText('Tag')).toHaveValue('news, it');
    expect(screen.getByText(/đã ôn 4 lần/i)).toBeInTheDocument();
    expect(screen.getByText(/quên 1 lần/i)).toBeInTheDocument();
    expect(screen.getByText(/ôn tới/i)).toBeInTheDocument();
  });
  test('sửa, thêm, xoá nghĩa rồi lưu: meaning_vi là JSON mảng; các ô khác được lưu', async () => {
    await seedCard();
    show();
    fireEvent.change(await screen.findByLabelText('Nghĩa 1'), { target: { value: 'bờ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nghĩa' }));
    fireEvent.change(screen.getByLabelText('Nghĩa 3'), { target: { value: 'dãy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xoá nghĩa 2' }));
    fireEvent.change(screen.getByLabelText('Bộ'), { target: { value: 'deck-news' } });
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'a, b' } });
    fireEvent.click(saveButton());
    await waitFor(async () => expect((await ctx.db.cards.get('c1'))!.meaning_vi).toBe('["bờ","dãy"]'));
    expect(await ctx.db.cards.get('c1')).toMatchObject({ deck_id: 'deck-news', tags: 'a, b' });
    expect((await ctx.db.outbox.toArray()).map((o) => o.id)).toEqual(['c1']);
    expect(await screen.findByText('Đã lưu')).toBeInTheDocument();
  });
  test('Lưu khoá khi chưa sửa gì', async () => {
    await seedCard();
    show();
    await screen.findByLabelText('Từ');
    expect(saveButton()).toBeDisabled();
  });
  test('xoá hết nghĩa, từ rỗng hoặc vượt giới hạn: khoá Lưu và báo lý do', async () => {
    await seedCard();
    show();
    await screen.findByLabelText('Từ');
    fireEvent.click(screen.getByRole('button', { name: 'Xoá nghĩa 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá nghĩa 1' }));
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(/nghĩa/i);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nghĩa' }));
    fireEvent.change(screen.getByLabelText('Nghĩa 1'), { target: { value: 'a' } });
    expect(saveButton()).not.toBeDisabled();
    fireEvent.change(screen.getByLabelText('Từ'), { target: { value: '  ' } });
    expect(saveButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Từ'), { target: { value: 'ok' } });
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 't'.repeat(501) } });
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(/tag/i);
  });
  test('nội dung độc hiện nguyên chữ', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await seedCard({ word: evil, meaning_vi: JSON.stringify([evil]), example: evil });
    const { container } = show();
    expect(await screen.findByLabelText('Từ')).toHaveValue(evil);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('nghe và mở trang gốc', () => {
  test('nút nghe gọi speak(word); mở trang gốc chỉ khi là http(s)', async () => {
    await seedCard();
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Nghe' }));
    expect(speakSpy).toHaveBeenCalledWith('bank');
    fireEvent.click(screen.getByRole('button', { name: 'Mở trang gốc' }));
    expect(openUrl).toHaveBeenCalledWith('https://a.test/p');
  });
  test.each(['javascript:alert(1)', 'data:text/html,x', ''])('link %j không có nút mở trang gốc', async (url) => {
    await seedCard({ source_url: url });
    show();
    await screen.findByLabelText('Từ');
    expect(screen.queryByRole('button', { name: 'Mở trang gốc' })).toBeNull();
  });
});

describe('rời màn hình và xoá', () => {
  test('chưa sửa: rời thẳng; đã sửa: hỏi lại, Ở lại giữ nguyên, Bỏ thay đổi thì rời', async () => {
    await seedCard();
    show();
    await screen.findByLabelText('Từ');
    fireEvent.click(screen.getByRole('link', { name: 'đi tới danh sách' }));
    expect(await screen.findByRole('heading', { name: 'Thẻ' })).toBeInTheDocument();
  });
  test('đã sửa mà bấm liên kết khác hoặc Quay lại: có hộp xác nhận', async () => {
    await seedCard();
    show();
    fireEvent.change(await screen.findByLabelText('Từ'), { target: { value: 'banks' } });
    fireEvent.click(screen.getByRole('link', { name: 'đi tới danh sách' }));
    const dialog = await screen.findByRole('dialog', { name: /bỏ thay đổi/i });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ở lại' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByLabelText('Từ')).toHaveValue('banks');
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại danh sách' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /bỏ thay đổi/i })).getByRole('button', { name: 'Bỏ thay đổi' }));
    expect(await screen.findByRole('heading', { name: 'Thẻ' })).toBeInTheDocument();
    expect((await ctx.db.cards.get('c1'))!.word).toBe('bank');
  });
  test('xoá qua xác nhận rồi về danh sách kèm hoàn tác', async () => {
    await seedCard();
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá thẻ' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }));
    expect(await screen.findByText('Đã xoá 1 thẻ')).toBeInTheDocument();
    expect((await ctx.db.cards.get('c1'))!.deleted_at).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    await waitFor(async () => expect((await ctx.db.cards.get('c1'))!.deleted_at).toBeNull());
  });
  test('thẻ không tồn tại hoặc đã xoá: Không tìm thấy thẻ', async () => {
    await seedCard({ deleted_at: 5 });
    show();
    expect(await screen.findByText('Không tìm thấy thẻ')).toBeInTheDocument();
    expect(screen.queryByLabelText('Từ')).toBeNull();
  });
});

describe('speak', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  test('không có speechSynthesis thì không làm gì và không ném lỗi', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    expect(() => speak('bank')).not.toThrow();
  });
  test('đọc bằng en-US và dừng câu đang đọc trước đó', () => {
    const spoken: { text: string; lang: string; rate: number }[] = [];
    const cancel = vi.fn();
    vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; rate = 1; constructor(t: string) { this.text = t; } });
    vi.stubGlobal('speechSynthesis', { speak: (u: { text: string; lang: string; rate: number }) => spoken.push(u), cancel });
    speak('bank', { rate: 0.8 });
    expect(cancel).toHaveBeenCalledOnce();
    expect(spoken).toMatchObject([{ text: 'bank', lang: 'en-US', rate: 0.8 }]);
  });
});
