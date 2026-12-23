import { act, fireEvent, screen, waitFor , within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Review } from '../src/pages/Review';
import type { Card } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const speak = vi.fn();
const at = (day: number) => new Date(2026, 11, day, 12).getTime();

// Reviewed cards, oldest due first, so the session order is the order of creation here.
async function card(id: string, dueDay: number, over: Partial<Card> = {}) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: `["nghĩa ${id}"]`, ipa: `/${id}/`, example: `Example ${id}.`,
    source_sentence: `The ${id} is here.`, source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over });
  await ctx.db.reviewStates.put({ card_id: id, state: 2, due_at: at(dueDay), last_review_at: at(1), stability: 3, difficulty: 5, reps: 2, lapses: 0, updated_at: 1, seq: 1 });
}
const show = () => renderAt(
  <Routes>
    <Route path="/review" element={<Review db={ctx.db} store={ctx.store} speak={speak} now={() => clock.now} />} />
    <Route path="/" element={<p>MÀN HÔM NAY</p>} />
  </Routes>, ctx.services, '/review');
// The heading shows before React attaches the screen's key listener; flush that before pressing keys.
const word = async (name: string) => { await screen.findByRole('heading', { name }); await act(async () => {}); };
const flip = () => fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
const rate = (label: string) => fireEvent.click(screen.getByRole('button', { name: label }));
const key = (k: string, extra: object = {}, target: Element | Window = window) => fireEvent.keyDown(target, { key: k, ...extra });
const rateButtons = () => screen.queryAllByRole('button', { name: /^(Quên|Khó|Được|Dễ)$/ });

beforeEach(async () => { clock.now = at(10); speak.mockClear(); ctx = makeServices(); await seedDeck(ctx.db); });

describe('mặt hỏi và đáp án', () => {
  test('mặt hỏi: từ, phiên âm, câu; chưa có nghĩa và nút chấm', async () => {
    await card('bank', 5, { source_sentence: 'We sat on the Bank of the river.' });
    show();
    await word('bank');
    expect(screen.getByText('/bank/')).toBeInTheDocument();
    expect(screen.getByTestId('flashcard')).toHaveTextContent('We sat on the Bank of the river.');
    expect(screen.queryByText('nghĩa bank')).toBeNull();
    expect(rateButtons()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Nghe' }));
    expect(speak).toHaveBeenLastCalledWith('bank');
    expect(rateButtons()).toHaveLength(0); // listening does not flip
  });
  test.each(['nút', 'chạm thẻ', 'Space'])('lật bằng %s: hiện nghĩa, ví dụ, bốn nút', async (how) => {
    await card('bank', 5);
    show();
    await word('bank');
    expect(screen.getByTestId('flashcard')).not.toHaveClass('flipped');
    if (how === 'nút') flip(); else if (how === 'Space') key(' '); else fireEvent.click(screen.getByTestId('flashcard'));
    expect(screen.getByText('nghĩa bank')).toBeInTheDocument();
    expect(screen.getByText('Example bank.')).toBeInTheDocument();
    expect(rateButtons()).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Nghe câu ví dụ' }));
    expect(speak).toHaveBeenLastCalledWith('Example bank.');
  });
  test('nghĩa câu chỉ hiện sau khi lật', async () => {
    await card('bank', 5, { sentence_vi: 'Câu đã dịch.' });
    show();
    await word('bank');
    expect(screen.queryByText('Câu đã dịch.')).toBeNull();
    flip();
    expect(screen.getByText('Câu đã dịch.')).toBeInTheDocument();
  });
  test('nội dung thẻ chứa HTML hiện nguyên chữ', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await card('e', 5, { word: evil, meaning_vi: JSON.stringify([evil]), example: evil, source_sentence: evil });
    const { container } = show();
    await word(evil);
    flip();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('chấm thẻ', () => {
  test('chấm xong sang thẻ kế, tiến độ tăng, thẻ mới ở mặt hỏi', async () => {
    await card('one', 3); await card('two', 4);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show();
    await word('one');
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    flip(); rate('Được');
    await word('two');
    expect(record).toHaveBeenCalledWith('one', 3);
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(rateButtons()).toHaveLength(0);
  });
  test('bấm hai lần liên tiếp hoặc giữ phím: một thẻ chỉ chấm một lần', async () => {
    await card('one', 3); await card('two', 4); await card('three', 5);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show();
    await word('one');
    flip();
    const good = screen.getByRole('button', { name: 'Được' });
    fireEvent.click(good); fireEvent.click(good); key('3');
    await word('two');
    flip(); key('3', { repeat: true });
    expect(record).toHaveBeenCalledTimes(1);
    key('3');
    await word('three');
    expect(record).toHaveBeenCalledTimes(2);
  });
  test('phím 1–4 chỉ có tác dụng sau khi lật; R nghe lại; Ctrl, Alt, Meta và phím trong ô nhập bị bỏ qua', async () => {
    await card('one', 3);
    const record = vi.spyOn(ctx.store, 'recordReview');
    show();
    await word('one');
    key('3');
    expect(record).not.toHaveBeenCalled();
    key('r');
    expect(speak).toHaveBeenLastCalledWith('one');
    key(' ');
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) key('1', { [mod]: true });
    const input = document.body.appendChild(document.createElement('input'));
    key('1', {}, input);
    input.remove();
    expect(record).not.toHaveBeenCalled();
    key('4');
    await waitFor(() => expect(record).toHaveBeenCalledWith('one', 4));
  });
  test('thẻ bị xoá giữa phiên bị bỏ qua, không bị hồi sinh', async () => {
    await card('one', 3); await card('two', 4); await card('three', 5);
    show();
    await word('one');
    await ctx.store.deleteCards(['two']);
    flip(); rate('Được');
    await word('three');
    expect((await ctx.db.cards.get('two'))!.deleted_at).not.toBeNull();
    expect((await ctx.db.reviewLogs.toArray()).map((l) => l.card_id)).toEqual(['one']);
  });
  test('thẻ đang hiện bị xoá rồi mới chấm: không ghi, sang thẻ kế', async () => {
    await card('one', 3); await card('two', 4);
    show();
    await word('one');
    flip();
    await ctx.store.deleteCards(['one']);
    rate('Được');
    await word('two');
    expect(await ctx.db.reviewLogs.count()).toBe(0);
  });
  test('thoát giữa chừng vẫn giữ kết quả đã chấm', async () => {
    await card('one', 3); await card('two', 4);
    show();
    await word('one');
    flip(); rate('Khó');
    await word('two');
    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }));
    expect(await screen.findByText('MÀN HÔM NAY')).toBeInTheDocument();
    expect(await ctx.db.reviewLogs.count()).toBe(1);
  });
  test('hàng đợi chốt lúc bắt đầu', async () => {
    await card('one', 3);
    show();
    await word('one');
    await card('added', 4);
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    flip(); rate('Được');
    expect(await screen.findByRole('heading', { name: 'Kết quả phiên ôn' })).toBeInTheDocument();
  });
});

describe('kết quả (A4)', () => {
  const finish = async () => {
    await card('one', 3); await card('two', 4); await card('three', 5); await card('four', 6);
    show();
    for (const [name, label] of [['one', 'Quên'], ['two', 'Khó'], ['three', 'Được'], ['four', 'Quên']]) { await word(name); flip(); rate(label); }
    await screen.findByRole('heading', { name: 'Kết quả phiên ôn' });
  };
  test('số thẻ, tỉ lệ đúng, từ đã quên, về Hôm nay', async () => {
    await finish();
    expect(screen.getByText('đúng 2 trên 4 thẻ')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((l) => within(l).getByRole('link').textContent)).toEqual(['one', 'four']); // each row also carries the meaning
    expect(screen.getByRole('link', { name: 'Về Hôm nay' })).toHaveAttribute('href', '/');
  });
  test('Ôn lại từ đã quên: chỉ luyện, có nút Tiếp, không ghi lịch', async () => {
    await finish();
    const record = vi.spyOn(ctx.store, 'recordReview');
    fireEvent.click(screen.getByRole('button', { name: 'Ôn lại từ đã quên' }));
    for (const name of ['one', 'four']) { await word(name); flip(); expect(rateButtons()).toHaveLength(0); rate('Tiếp'); }
    await screen.findByRole('heading', { name: 'Kết quả phiên ôn' });
    expect(record).not.toHaveBeenCalled();
    expect(screen.getByText('đúng 2 trên 4 thẻ')).toBeInTheDocument();
  });
  test('không quên từ nào thì không có nút ôn lại', async () => {
    await card('one', 3);
    show();
    await word('one'); flip(); rate('Dễ');
    await screen.findByRole('heading', { name: 'Kết quả phiên ôn' });
    expect(screen.queryByRole('button', { name: 'Ôn lại từ đã quên' })).toBeNull();
  });
  test('không có thẻ đến hạn', async () => {
    show();
    expect(await screen.findByText('Không có thẻ đến hạn')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Hôm nay' })).toBeInTheDocument();
  });
});
