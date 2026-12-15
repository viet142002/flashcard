import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Link, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Review } from '../src/pages/Review';
import type { Card, Mode } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const speak = vi.fn();
const at = (day: number) => new Date(2026, 11, day, 12).getTime();

// Reviewed cards, oldest due first, so the session order is the order of due days.
async function card(id: string, dueDay: number, over: Partial<Card> = {}, dueAt = at(dueDay)) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: `["nghĩa ${id}"]`, ipa: `/${id}/`, example: '',
    source_sentence: `The ${id} is here.`, source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over });
  await ctx.db.reviewStates.put({ card_id: id, state: 2, due_at: dueAt, last_review_at: at(1), stability: 3, difficulty: 5, reps: 2, lapses: 0, updated_at: 1, seq: 1 });
}
const show = (mode: Mode) => renderAt(
  <Routes>
    <Route path="/review" element={<Review mode={mode} db={ctx.db} store={ctx.store} speak={speak} now={() => clock.now} />} />
    <Route path="/" element={<p>MÀN HÔM NAY</p>} />
  </Routes>, ctx.services, '/review');
const input = () => screen.findByRole('textbox', { name: 'Từ tiếng Anh' }) as Promise<HTMLInputElement>;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
async function type(text: string) {
  const box = await input();
  await waitFor(() => expect(box).not.toBeDisabled());
  fireEvent.change(box, { target: { value: text } });
  click('Kiểm tra');
}
const next = async () => fireEvent.click(await screen.findByRole('button', { name: 'Tiếp' }));
const done = () => screen.findByRole('heading', { name: 'Kết quả phiên ôn' });

beforeEach(async () => { clock.now = at(10); speak.mockClear(); ctx = makeServices(); await seedDeck(ctx.db); });

describe('Gõ từ', () => {
  test('mặt hỏi: nghĩa và câu che từ, không lộ từ, phiên âm hay nút nghe', async () => {
    await card('bank', 5);
    show('type');
    await input();
    expect(screen.getByText('nghĩa bank')).toBeInTheDocument();
    expect(screen.getByText('The ___ is here.')).toBeInTheDocument();
    expect(screen.queryByText('bank')).toBeNull();
    expect(screen.queryByText('/bank/')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nghe' })).toBeNull();
  });
  test('đúng rồi sai: chấm Được và Quên với mode type, tổng kết 50%', async () => {
    await card('one', 3); await card('two', 4);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('type');
    await type('  ONE ');
    expect(await screen.findByRole('status')).toHaveTextContent('✓ Đúng');
    await next();
    await screen.findByText('nghĩa two');
    await type('tvo');
    expect(await screen.findByText('✗ Sai')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'two' })).toBeInTheDocument();
    expect(screen.getByTestId('diff').querySelectorAll('.mark-bad').length).toBeGreaterThan(0);
    await next();
    await done();
    expect(record.mock.calls).toEqual([['one', 3, 'type'], ['two', 1, 'type']]);
    expect(screen.getByText('Đã ôn 2 thẻ, đúng 50%')).toBeInTheDocument();
  });
  test('Không biết là sai', async () => {
    await card('one', 3);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('type');
    await input();
    click('Không biết');
    expect(await screen.findByText('✗ Sai')).toBeInTheDocument();
    expect(record).toHaveBeenCalledWith('one', 1, 'type');
  });
  test('gửi hai lần liền chỉ ghi một lượt; giữ Enter không bấm Tiếp', async () => {
    await card('one', 3);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('type');
    const box = await input();
    fireEvent.change(box, { target: { value: 'one' } });
    fireEvent.submit(box.form!); fireEvent.submit(box.form!);
    const button = await screen.findByRole('button', { name: 'Tiếp' });
    expect(record).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
  });
  test('ô trống và Enter khi bộ gõ đang ghép chữ không chấm', async () => {
    await card('one', 3);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('type');
    const box = await input();
    fireEvent.submit(box.form!);
    expect(fireEvent.keyDown(box, { key: 'Enter', isComposing: true })).toBe(false);
    expect(record).not.toHaveBeenCalled();
  });
  test('R không đọc từ trước khi trả lời, sau đó thì đọc', async () => {
    await card('one', 3);
    show('type');
    await input();
    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(speak).not.toHaveBeenCalled();
    await type('one');
    await screen.findByRole('button', { name: 'Tiếp' });
    fireEvent.keyDown(window, { key: 'r' });
    expect(speak).toHaveBeenLastCalledWith('one');
  });
  test('lưu lỗi: báo lỗi, chưa sang bước sau, gửi lại được', async () => {
    await card('one', 3);
    vi.spyOn(ctx.store, 'recordReview').mockRejectedValueOnce(new Error('boom'));
    show('type');
    await type('one');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tiếp' })).toBeNull();
    await type('one');
    expect(await screen.findByRole('button', { name: 'Tiếp' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  test('hết hàng đợi: luyện mọi thẻ, không ghi gì', async () => {
    await card('later', 20);
    const before = await ctx.db.reviewStates.toArray();
    show('type');
    expect(await screen.findByText('Luyện tập, không đổi lịch ôn')).toBeInTheDocument();
    await type('later');
    await next();
    await done();
    expect(screen.getByText('Đã ôn 1 thẻ, đúng 100%')).toBeInTheDocument();
    expect(await ctx.db.reviewLogs.count()).toBe(0);
    expect(await ctx.db.reviewStates.toArray()).toEqual(before);
  });
  test('chưa có thẻ nào', async () => {
    show('type');
    expect(await screen.findByText('Chưa có thẻ để luyện')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Hôm nay' })).toBeInTheDocument();
  });
  test('ôn lại từ đã quên: trả lời được câu đầu, không ghi, giữ tổng kết', async () => {
    await card('one', 3);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('type');
    await type('nope');
    await next();
    await done();
    click('Ôn lại từ đã quên');
    await type('one');
    expect(await screen.findByText('✓ Đúng')).toBeInTheDocument();
    await next();
    await done();
    expect(record).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đã ôn 1 thẻ, đúng 0%')).toBeInTheDocument();
  });
  test('thẻ đang hỏi bị xoá rồi mới trả lời: không ghi, sang thẻ kế', async () => {
    await card('one', 3); await card('two', 4);
    show('type');
    await input();
    await ctx.store.deleteCards(['one']);
    await type('one');
    expect(await screen.findByText('nghĩa two')).toBeInTheDocument();
    expect(await ctx.db.reviewLogs.count()).toBe(0);
  });
  test('nội dung HTML hiện nguyên chữ', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await card('e', 5, { word: evil, meaning_vi: JSON.stringify([evil]), source_sentence: evil });
    const { container } = show('type');
    await type('x');
    await screen.findByText('✗ Sai');
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('route', () => {
  test('kiểu lạ về Hôm nay', async () => {
    renderAt(<AppRoutes />, ctx.services, '/review/xyz');
    expect(await screen.findByRole('heading', { name: 'Hôm nay' })).toBeInTheDocument();
  });
  test('đổi kiểu không mang theo tiến độ cũ', async () => {
    for (const [i, id] of ['one', 'two', 'three', 'four'].entries()) await card(id, 0, {}, i + 1);
    renderAt(<><Link to="/review/choice">đổi kiểu</Link><AppRoutes /></>, ctx.services, '/review/type');
    await type('one');
    await next();
    await screen.findByText('2 / 4');
    fireEvent.click(screen.getByRole('link', { name: 'đổi kiểu' }));
    expect(await screen.findByText(/^1 \/ \d$/)).toBeInTheDocument();
  });
});

describe('Trắc nghiệm', () => {
  const options = () => screen.queryAllByRole('button', { name: /^[1-4]\. / }) as HTMLButtonElement[];
  const four = async () => { await card('one', 3); await card('two', 4); await card('three', 5); await card('four', 6); };
  const ready = async () => { await screen.findByRole('heading', { name: 'one' }); await waitFor(() => expect(options()).toHaveLength(4)); };
  const right = () => options().find((b) => b.textContent!.includes('nghĩa one'))!;
  const wrong = () => options().find((b) => !b.textContent!.includes('nghĩa one'))!;
  test('chưa đủ 4 nghĩa khác nhau thì khoá và nói lý do', async () => {
    await card('one', 3); await card('two', 4); await card('three', 5); await card('four', 6, { meaning_vi: '["nghĩa one"]' });
    show('choice');
    expect(await screen.findByText('Cần ít nhất 4 thẻ có nghĩa khác nhau')).toBeInTheDocument();
    expect(options()).toHaveLength(0);
  });
  test('từ, phiên âm, 4 đáp án và chỉ một đáp án đúng', async () => {
    await four();
    show('choice');
    await ready();
    expect(screen.getByText('/one/')).toBeInTheDocument();
    expect(options().filter((b) => b.textContent!.includes('nghĩa one'))).toHaveLength(1);
  });
  test('đúng: rating 3, đánh dấu ✓', async () => {
    await four();
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('choice');
    await ready();
    fireEvent.click(right());
    await screen.findByText('✓ Đúng');
    expect(record).toHaveBeenCalledWith('one', 3, 'choice');
    expect(right().textContent).toContain('✓');
    expect(screen.getAllByRole('heading', { name: 'one' })).toHaveLength(1);
  });
  test('sai: rating 1, ✗ ở đáp án chọn, ✓ ở đáp án đúng, khoá nút, giữ thứ tự', async () => {
    await four();
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('choice');
    await ready();
    const before = options().map((b) => b.textContent);
    const picked = wrong();
    fireEvent.click(picked);
    await screen.findByText('✗ Sai');
    expect(record).toHaveBeenCalledWith('one', 1, 'choice');
    expect(picked.textContent).toContain('✗');
    expect(right().textContent).toContain('✓');
    expect(options().every((b) => b.disabled)).toBe(true);
    expect(options().map((b) => b.textContent!.replace(/ [✓✗]$/, ''))).toEqual(before);
  });
  test('phím 2 chọn đáp án thứ hai; giữ phím, Ctrl không tính; hai đáp án liền chỉ ghi một lượt', async () => {
    await four();
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('choice');
    await ready();
    fireEvent.keyDown(window, { key: '2', repeat: true });
    fireEvent.keyDown(window, { key: '2', ctrlKey: true });
    expect(record).not.toHaveBeenCalled();
    const second = options()[1]!.textContent!;
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.click(options()[0]!);
    await screen.findByRole('button', { name: 'Tiếp' });
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith('one', second.includes('nghĩa one') ? 3 : 1, 'choice');
    expect(options()[1]!.textContent).toMatch(/[✓✗]$/);
  });
});

describe('Nghe', () => {
  const stub = () => vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: vi.fn(), cancel: vi.fn() });
  afterEach(() => vi.unstubAllGlobals());
  test('đọc từ khi vào câu và không để lộ chữ', async () => {
    stub(); await card('one', 3);
    const { container } = show('listen');
    await input();
    await waitFor(() => expect(speak).toHaveBeenCalledWith('one'));
    for (const hidden of ['one', '/one/', 'nghĩa one']) expect(container.textContent).not.toContain(hidden);
    expect(container.textContent).not.toContain('is here');
  });
  test('nghe lại bằng nút và phím R; R trong ô nhập là chữ', async () => {
    stub(); await card('one', 3);
    show('listen');
    const box = await input();
    await waitFor(() => expect(speak).toHaveBeenCalled()); // the autoplay runs in an effect
    speak.mockClear();
    click('Nghe lại');
    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(box, { key: 'r' });
    expect(speak.mock.calls).toEqual([['one'], ['one']]);
  });
  test('đúng: chấm mode listen, hiện từ và nghĩa; câu kế đọc từ kế', async () => {
    stub(); await card('one', 3); await card('two', 4);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show('listen');
    await type('one');
    await screen.findByText('✓ Đúng');
    expect(record).toHaveBeenCalledWith('one', 3, 'listen');
    expect(screen.getByRole('heading', { name: 'one' })).toBeInTheDocument();
    expect(screen.getByText('nghĩa one')).toBeInTheDocument();
    await next();
    await waitFor(() => expect(speak).toHaveBeenLastCalledWith('two'));
  });
  test('trình duyệt không có giọng đọc: nói lý do, không có ô nhập', async () => {
    vi.stubGlobal('speechSynthesis', undefined); await card('one', 3);
    show('listen');
    expect(await screen.findByText('Trình duyệt này không đọc được giọng nói.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('bố cục sau khi trả lời', () => {
  test('Trắc nghiệm: thẻ đáp án chỉ hiện câu gốc, không lặp nghĩa', async () => {
    await card('one', 3); await card('two', 4); await card('three', 5); await card('four', 6);
    show('choice');
    fireEvent.click(await screen.findByRole('button', { name: /nghĩa one/ }));
    expect(await screen.findByText('The one is here.')).toBeInTheDocument();
    expect(screen.getAllByText(/nghĩa one/)).toHaveLength(1);
  });
  test('Gõ từ sai: một thẻ kết quả gồm đúng/sai, từ (đúng một lần), nghĩa; hết ô nhập', async () => {
    await card('London', 3);
    show('type');
    await type('lndon');
    const result = await screen.findByTestId('result');
    expect(result).toHaveTextContent('✗ Sai');
    expect(result).toHaveTextContent('nghĩa London');
    expect(result).toHaveTextContent('Bạn gõ: lndon');
    expect(screen.getByRole('heading', { name: 'London' }).querySelector('.mark-bad')).toHaveTextContent('o');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
  test('Gõ từ đúng: không có dòng "Bạn gõ"', async () => {
    await card('one', 3);
    show('type');
    await type('one');
    expect(await screen.findByTestId('result')).not.toHaveTextContent('Bạn gõ');
  });
});
