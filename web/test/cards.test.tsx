import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Cards } from '../src/pages/Cards';
import type { Card } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

type Ctx = ReturnType<typeof makeServices>;
let ctx: Ctx;
const lookup = vi.fn();

const card = (id: string, over: Partial<Card> = {}): Card => ({
  id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: `["nghĩa ${id}"]`, ipa: '', example: '', source_sentence: '', source_url: '',
  tags: '', meaning_source: 'dict', updated_at: Number(clock.now), deleted_at: null, seq: 1, ...over });
const addCard = async (id: string, over: Partial<Card> = {}, reps = 0, dueAt = clock.now) => {
  await ctx.db.cards.put(card(id, over));
  await ctx.db.reviewStates.put({ card_id: id, state: 0, due_at: dueAt, last_review_at: null, stability: 0, difficulty: 0, reps, lapses: 0, updated_at: 1, seq: 1 });
};
const show = (props: { undoMs?: number } = {}) => renderAt(<Cards store={ctx.store} lookup={lookup} {...props} />, ctx.services);
const rows = () => screen.queryAllByRole('listitem');
const selectMode = () => { fireEvent.click(screen.getByRole('button', { name: 'Thêm thao tác' })); fireEvent.click(screen.getByRole('button', { name: 'Chọn nhiều' })); };

beforeEach(async () => {
  clock.now = 1_000_000;
  lookup.mockReset();
  lookup.mockResolvedValue({ ok: true, data: { lemma: 'bank', found: true, ipa: '/bæŋk/', entries: [{ pos: 'noun', ipa: '/bæŋk/', meanings: ['Bờ sông.', 'Ngân hàng.'], examples: ['On the bank.'] }] } });
  ctx = makeServices();
  await seedDeck(ctx.db);
  await seedDeck(ctx.db, 'deck-news', 'Báo', 0);
});

describe('danh sách', () => {
  test('mỗi dòng có từ, nghĩa chính, bộ, ngày ôn tới (hoặc Mới)', async () => {
    await addCard('bank', { deck_id: 'deck-news', meaning_vi: '["bờ sông","ngân hàng"]' }, 3, Date.UTC(2027, 0, 15));
    await addCard('river', {}, 0);
    show();
    const row = (await screen.findByText('bank')).closest('li')!;
    expect(within(row).getByText('bờ sông')).toBeInTheDocument();
    expect(within(row).getByText('Báo')).toBeInTheDocument();
    expect(within(row).getByText(/ôn tới/i)).toBeInTheDocument();
    expect(within(screen.getByText('river').closest('li')!).getByText('Mới')).toBeInTheDocument();
  });
  test('tìm theo từ hoặc nghĩa, lọc theo bộ, tag, trạng thái và kết hợp', async () => {
    await addCard('bank', { tags: 'news, it', meaning_vi: '["bờ sông"]' }, 3, 10);
    await addCard('river', { deck_id: 'deck-news', tags: 'nature', meaning_vi: '["sông ngòi"]' }, 0);
    await addCard('stone', { tags: 'news', meaning_vi: '["đá"]' }, 3, clock.now + 9_999_999);
    show();
    await screen.findByText('bank');
    fireEvent.change(screen.getByLabelText('Tìm từ hoặc nghĩa'), { target: { value: 'sông' } });
    await waitFor(() => expect(rows().map((r) => r.textContent)).toHaveLength(2));
    fireEvent.change(screen.getByLabelText('Bộ'), { target: { value: 'deck-news' } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByText('river')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tìm từ hoặc nghĩa'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Bộ'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'news' } });
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'due' } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByText('bank')).toBeInTheDocument();
  });
  test('trống (chưa có thẻ) khác không có kết quả tìm kiếm', async () => {
    show();
    expect(await screen.findByText(/chưa có thẻ/i)).toBeInTheDocument();
    expect(screen.queryByText(/không có thẻ khớp/i)).toBeNull();
  });
  test('không có kết quả: báo khác và có nút xoá bộ lọc', async () => {
    await addCard('bank');
    show();
    await screen.findByText('bank');
    fireEvent.change(screen.getByLabelText('Tìm từ hoặc nghĩa'), { target: { value: 'zzz' } });
    expect(await screen.findByText(/không có thẻ khớp/i)).toBeInTheDocument();
    expect(screen.queryByText(/chưa có thẻ/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    expect(await screen.findByText('bank')).toBeInTheDocument();
  });
  test('từ và nghĩa chứa HTML hiện nguyên chữ', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await addCard('evil', { word: evil, meaning_vi: JSON.stringify([evil]) });
    const { container } = show();
    expect((await screen.findAllByText(evil)).length).toBeGreaterThan(0);
    expect(container.querySelector('img')).toBeNull();
  });
  test('lỗi đọc dữ liệu: trạng thái lỗi, Thử lại đọc lại', async () => {
    await addCard('bank');
    const real = ctx.store.listCards;
    let fail = true;
    const store = { ...ctx.store, listCards: async (f: Parameters<typeof real>[0]) => { if (fail) throw new Error('boom'); return real(f); } };
    renderAt(<Cards store={store} lookup={lookup} />, ctx.services);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('bank')).toBeInTheDocument();
  });
});

describe('chọn nhiều', () => {
  test('chuyển bộ cho các thẻ đã chọn', async () => {
    await addCard('a'); await addCard('b'); await addCard('c');
    show();
    await screen.findByText('a');
    selectMode();
    fireEvent.click(screen.getByLabelText('Chọn a'));
    fireEvent.click(screen.getByLabelText('Chọn b'));
    expect(screen.getByText('Đã chọn 2')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Chuyển sang bộ'), { target: { value: 'deck-news' } });
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển' }));
    await waitFor(async () => expect((await ctx.db.cards.get('a'))!.deck_id).toBe('deck-news'));
    expect((await ctx.db.cards.get('b'))!.deck_id).toBe('deck-news');
    expect((await ctx.db.cards.get('c'))!.deck_id).toBe('deck-chung');
  });
  test('xoá phải xác nhận; có thanh Đã xoá kèm Hoàn tác trong thời gian cho phép', async () => {
    await addCard('a'); await addCard('b');
    show({ undoMs: 150 });
    await screen.findByText('a');
    selectMode();
    fireEvent.click(screen.getByLabelText('Chọn a'));
    fireEvent.click(screen.getByLabelText('Chọn b'));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    expect(await ctx.db.cards.get('a')).toMatchObject({ deleted_at: null }); // not yet: waiting for confirmation
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }));
    expect(await screen.findByText('Đã xoá 2 thẻ')).toBeInTheDocument();
    await waitFor(() => expect(rows()).toHaveLength(0));
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(await screen.findByText('a')).toBeInTheDocument();
    expect(await screen.findByText('b')).toBeInTheDocument();
    expect(screen.queryByText('Đã xoá 2 thẻ')).toBeNull();
  });
  test('quá thời gian hoàn tác thì nút biến mất và thẻ vẫn bị xoá', async () => {
    await addCard('a');
    show({ undoMs: 60 });
    await screen.findByText('a');
    selectMode();
    fireEvent.click(screen.getByLabelText('Chọn a'));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }));
    await screen.findByText('Đã xoá 1 thẻ');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Hoàn tác' })).toBeNull(), { timeout: 1000 });
    expect((await ctx.db.cards.get('a'))!.deleted_at).not.toBeNull();
  });
  test('Huỷ hộp xác nhận không xoá gì', async () => {
    await addCard('a');
    show();
    await screen.findByText('a');
    selectMode();
    fireEvent.click(screen.getByLabelText('Chọn a'));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(await ctx.db.cards.get('a')).toMatchObject({ deleted_at: null });
  });
});

describe('thêm thẻ tay', () => {
  const open = async () => { show(); await screen.findByText(/chưa có thẻ/i); fireEvent.click(screen.getByRole('button', { name: 'Thêm thẻ' })); };
  const dialog = () => within(screen.getByRole('dialog'));

  test('gợi ý nghĩa và phiên âm từ từ điển (không kèm câu), chọn gợi ý rồi lưu', async () => {
    await open();
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'bank' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Tra từ điển' }));
    fireEvent.click(await dialog().findByRole('button', { name: '+ Ngân hàng.' }));
    expect(lookup).toHaveBeenCalledWith('bank');
    expect(dialog().getByLabelText('Nghĩa (mỗi dòng một nghĩa)')).toHaveValue('Ngân hàng.');
    expect(dialog().getByLabelText('Phiên âm')).toHaveValue('/bæŋk/');
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    expect(await screen.findByText('bank')).toBeInTheDocument();
    const saved = (await ctx.db.cards.toArray())[0];
    expect(saved).toMatchObject({ word: 'bank', meaning_vi: '["Ngân hàng."]', ipa: '/bæŋk/', meaning_source: 'manual', deck_id: 'deck-chung' });
  });
  test('lưu được cả khi không tra ra từ hoặc mất mạng; chưa có nghĩa thì khoá nút Lưu', async () => {
    lookup.mockResolvedValue({ ok: false, error: 'offline' });
    await open();
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'zzz' } });
    expect(dialog().getByRole('button', { name: 'Lưu thẻ' })).toBeDisabled();
    fireEvent.click(dialog().getByRole('button', { name: 'Tra từ điển' }));
    expect(await dialog().findByText(/không tra được/i)).toBeInTheDocument();
    fireEvent.change(dialog().getByLabelText('Nghĩa (mỗi dòng một nghĩa)'), { target: { value: 'tự gõ\n\nnghĩa hai' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    expect(await screen.findByText('zzz')).toBeInTheDocument();
    expect((await ctx.db.cards.toArray())[0].meaning_vi).toBe('["tự gõ","nghĩa hai"]');
  });
  test('lưu dạng gốc mà từ điển trả về', async () => {
    lookup.mockResolvedValue({ ok: true, data: { lemma: 'go', found: true, ipa: '/gəʊ/', entries: [{ pos: 'verb', ipa: '/gəʊ/', meanings: ['Đi.'], examples: ['Go home.'] }] } });
    await open();
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'went' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Tra từ điển' }));
    fireEvent.click(await dialog().findByRole('button', { name: '+ Đi.' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    expect(await screen.findByText('went')).toBeInTheDocument();
    expect((await ctx.db.cards.toArray())[0]).toMatchObject({ word: 'went', lemma: 'go', ipa: '/gəʊ/', example: 'Go home.' });
  });
  test('đổi từ sau khi tra thì bỏ gợi ý, phiên âm, ví dụ và dạng gốc của từ cũ', async () => {
    await open();
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'bank' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Tra từ điển' }));
    await dialog().findByRole('button', { name: '+ Ngân hàng.' });
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'river' } });
    expect(dialog().queryByRole('button', { name: '+ Ngân hàng.' })).toBeNull();
    expect(dialog().getByLabelText('Phiên âm')).toHaveValue('');
    fireEvent.change(dialog().getByLabelText('Nghĩa (mỗi dòng một nghĩa)'), { target: { value: 'sông' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    expect(await screen.findByText('river')).toBeInTheDocument();
    expect((await ctx.db.cards.toArray())[0]).toMatchObject({ lemma: 'river', ipa: '', example: '' });
  });
  test('mở hộp thì con trỏ ở ô Từ; Esc đóng hộp', async () => {
    await open();
    expect(dialog().getByLabelText('Từ')).toHaveFocus();
    fireEvent.keyDown(dialog().getByLabelText('Từ'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  test('từ đã có: hỏi trước, Thêm vào thẻ cũ chỉ thêm nghĩa mới', async () => {
    await open();
    await addCard('old', { word: 'Banks', lemma: 'bank', meaning_vi: '["bờ"]', deck_id: 'deck-news' });
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'Bank' } });
    fireEvent.change(dialog().getByLabelText('Nghĩa (mỗi dòng một nghĩa)'), { target: { value: 'Bờ\nngân hàng' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent('Đã có thẻ “Banks”: bờ');
    expect(await ctx.db.cards.count()).toBe(1);
    fireEvent.click(dialog().getByRole('button', { name: 'Thêm vào thẻ cũ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await ctx.db.cards.count()).toBe(1);
    expect((await ctx.db.cards.get('old'))!).toMatchObject({ meaning_vi: '["bờ","ngân hàng"]', deck_id: 'deck-news' });
  });
  test('từ đã có: Tạo thẻ mới vẫn tạo; đổi từ thì hết cảnh báo', async () => {
    await open();
    await addCard('old', { word: 'bank', lemma: 'bank' });
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'bank' } });
    fireEvent.change(dialog().getByLabelText('Nghĩa (mỗi dòng một nghĩa)'), { target: { value: 'a' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    await dialog().findByRole('alert');
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'banking' } });
    expect(dialog().queryByRole('alert')).toBeNull();
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'bank' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    fireEvent.click(await dialog().findByRole('button', { name: 'Tạo thẻ mới' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await ctx.db.cards.count()).toBe(2);
  });
  test('từ quá dài bị báo lỗi và không đóng hộp', async () => {
    await open();
    fireEvent.change(dialog().getByLabelText('Từ'), { target: { value: 'x'.repeat(70) } });
    fireEvent.change(dialog().getByLabelText('Nghĩa (mỗi dòng một nghĩa)'), { target: { value: 'a' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Lưu thẻ' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent(/64/);
    expect(await ctx.db.cards.count()).toBe(0);
  });
});
