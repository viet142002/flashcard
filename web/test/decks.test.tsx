import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { Decks } from '../src/pages/Decks';
import type { Card } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;

const addCard = (id: string, deckId: string, tags = '') => ctx.db.cards.put({
  id, deck_id: deckId, word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags,
  meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 } as Card);
const show = () => renderAt(<Decks store={ctx.store} />, ctx.services);
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(async () => {
  clock.now = 1_000_000;
  ctx = makeServices();
  await seedDeck(ctx.db);
});

describe('bộ thẻ', () => {
  test('danh sách bộ kèm số thẻ; bộ "Chung" không có nút xoá nhưng đổi tên được', async () => {
    await seedDeck(ctx.db, 'd2', 'Báo', 0);
    await addCard('a', 'deck-chung'); await addCard('b', 'd2'); await addCard('c', 'd2');
    show();
    const chung = (await screen.findByText('Chung')).closest('li')!;
    expect(within(chung).getByText('1 thẻ')).toBeInTheDocument();
    expect(within(chung).queryByRole('button', { name: /^Xoá/ })).toBeNull();
    expect(within(chung).getByRole('button', { name: 'Đổi tên Chung' })).toBeInTheDocument();
    expect(within(screen.getByText('Báo').closest('li')!).getByText('2 thẻ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xoá Báo' })).toBeInTheDocument();
  });
  test('tạo bộ: tên rỗng bị chặn; tạo xong bộ xuất hiện', async () => {
    show();
    await screen.findByText('Chung');
    expect(screen.getByRole('button', { name: 'Tạo bộ' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Tên bộ mới'), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Tạo bộ' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Tên bộ mới'), { target: { value: 'Đọc báo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bộ' }));
    expect(await screen.findByText('Đọc báo')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên bộ mới')).toHaveValue('');
  });
  test('đổi tên tại chỗ; tên quá dài báo lỗi và giữ tên cũ', async () => {
    await seedDeck(ctx.db, 'd2', 'Báo', 0);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi tên Báo' }));
    fireEvent.change(screen.getByLabelText('Tên mới của bộ Báo'), { target: { value: 'x'.repeat(201) } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu tên' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/200/);
    fireEvent.change(screen.getByLabelText('Tên mới của bộ Báo'), { target: { value: 'Đọc báo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu tên' }));
    expect(await screen.findByText('Đọc báo')).toBeInTheDocument();
    expect((await ctx.db.decks.get('d2'))!.name).toBe('Đọc báo');
  });
  test('xoá bộ rỗng chỉ cần xác nhận', async () => {
    await seedDeck(ctx.db, 'd2', 'Rỗng', 0);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá Rỗng' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Xoá bộ' }));
    await waitFor(async () => expect((await ctx.db.decks.get('d2'))!.deleted_at).not.toBeNull());
    await waitFor(() => expect(screen.queryByText('Rỗng')).toBeNull());
  });
  test('xoá bộ có thẻ: buộc chọn chuyển thẻ (kèm bộ đích, không gồm chính nó) hoặc xoá cả thẻ', async () => {
    await seedDeck(ctx.db, 'd2', 'Tạm', 0);
    await seedDeck(ctx.db, 'd3', 'Đích', 0);
    await addCard('a', 'd2');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá Tạm' }));
    const confirmBtn = () => dialog().getByRole('button', { name: 'Xoá bộ' });
    expect(confirmBtn()).toBeDisabled();
    fireEvent.click(dialog().getByLabelText('Chuyển thẻ sang bộ khác'));
    expect(confirmBtn()).toBeDisabled();
    const options = [...dialog().getByLabelText('Bộ đích').querySelectorAll('option')].map((o) => o.textContent);
    expect(options).not.toContain('Tạm');
    expect(options).toEqual(expect.arrayContaining(['Chung', 'Đích']));
    fireEvent.change(dialog().getByLabelText('Bộ đích'), { target: { value: 'd3' } });
    expect(confirmBtn()).not.toBeDisabled();
    fireEvent.click(confirmBtn());
    await waitFor(async () => expect((await ctx.db.cards.get('a'))!.deck_id).toBe('d3'));
    expect((await ctx.db.decks.get('d2'))!.deleted_at).not.toBeNull();
  });
  test('xoá bộ kèm xoá cả thẻ', async () => {
    await seedDeck(ctx.db, 'd2', 'Tạm', 0);
    await addCard('a', 'd2');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá Tạm' }));
    fireEvent.click(dialog().getByLabelText(/Xoá cả 1 thẻ/));
    fireEvent.click(dialog().getByRole('button', { name: 'Xoá bộ' }));
    await waitFor(async () => expect((await ctx.db.cards.get('a'))!.deleted_at).not.toBeNull());
  });
});

describe('tag', () => {
  test('chưa có tag nào: báo Chưa có tag', async () => {
    await addCard('a', 'deck-chung');
    show();
    expect(await screen.findByText('Chưa có tag')).toBeInTheDocument();
  });
  test('danh sách tag kèm số thẻ; đổi tên (gộp khi trùng) và xoá qua xác nhận', async () => {
    await addCard('a', 'deck-chung', 'news, it'); await addCard('b', 'deck-chung', 'news'); await addCard('c', 'deck-chung', 'it');
    show();
    const news = (await screen.findByText('news')).closest('li')!;
    expect(within(news).getByText('2 thẻ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đổi tên tag news' }));
    fireEvent.change(dialog().getByLabelText('Tên tag mới'), { target: { value: 'it' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Đổi tên' }));
    await waitFor(async () => expect((await ctx.db.cards.get('a'))!.tags).toBe('it'));
    expect((await ctx.db.cards.get('b'))!.tags).toBe('it');
    await waitFor(() => expect(screen.queryByText('news')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tag it' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Xoá tag' }));
    await waitFor(async () => expect((await ctx.db.cards.get('c'))!.tags).toBe(''));
    expect(await screen.findByText('Chưa có tag')).toBeInTheDocument();
  });
  test('tên tag có dấu phẩy bị từ chối với thông báo', async () => {
    await addCard('a', 'deck-chung', 'news');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi tên tag news' }));
    fireEvent.change(dialog().getByLabelText('Tên tag mới'), { target: { value: 'a,b' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Đổi tên' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent(/dấu phẩy/i);
    expect((await ctx.db.cards.get('a'))!.tags).toBe('news');
  });
});

test('tên bộ và tag chứa HTML hiện nguyên chữ', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  await seedDeck(ctx.db, 'd2', evil, 0);
  await addCard('a', 'd2', evil);
  const { container } = show();
  expect((await screen.findAllByText(evil)).length).toBeGreaterThan(0);
  expect(container.querySelector('img')).toBeNull();
});
