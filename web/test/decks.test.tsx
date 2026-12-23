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
// Secondary actions live behind the row's menu button.
const menu = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: `Thao tác với ${name}` }));
const pick = (name: string) => fireEvent.click(dialog().getByRole('button', { name }));

beforeEach(async () => {
  clock.now = 1_000_000;
  ctx = makeServices();
  await seedDeck(ctx.db);
});

describe('bộ thẻ', () => {
  test('mỗi bộ một dòng: tên mở danh sách thẻ, số thẻ, không còn nút xoá trên dòng', async () => {
    await seedDeck(ctx.db, 'd2', 'Báo', 0);
    await addCard('a', 'deck-chung'); await addCard('b', 'd2'); await addCard('c', 'd2');
    show();
    const bao = (await screen.findByText('Báo')).closest('li')!;
    expect(within(bao).getByText(/2 thẻ/)).toBeInTheDocument();
    expect(within(bao).getByRole('link', { name: 'Báo' })).toHaveAttribute('href', '/cards?deck=d2');
    expect(within(bao).getAllByRole('button')).toHaveLength(1);
    await menu('bộ Chung');
    expect(dialog().queryByRole('button', { name: 'Xoá bộ' })).toBeNull();
  });
  test('có thẻ đến hạn thì có nút Ôn đúng bộ đó; không có thì ghi rõ', async () => {
    await seedDeck(ctx.db, 'd2', 'Báo', 0);
    await addCard('b', 'd2'); await addCard('sau', 'deck-chung');
    await ctx.db.reviewStates.put({ card_id: 'sau', state: 2, due_at: Date.now() + 9 * 86_400_000, last_review_at: 1, stability: 3, difficulty: 5, reps: 2, lapses: 0, updated_at: 1, seq: 1 });
    renderAt(<Decks store={ctx.store} db={ctx.db} />, ctx.services);
    const bao = (await screen.findByText('Báo')).closest('li')!;
    expect(await within(bao).findByRole('link', { name: 'Ôn bộ Báo' })).toHaveAttribute('href', '/review?deck=d2');
    expect(within(bao).getByText(/1 đến hạn/)).toBeInTheDocument();
    expect(within(screen.getByText('Chung').closest('li')!).getByText(/không có thẻ đến hạn/)).toBeInTheDocument();
  });
  test('tạo bộ trong hộp thoại: tên rỗng bị chặn; tạo xong thì đóng và bộ xuất hiện', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Bộ mới' }));
    expect(dialog().getByRole('button', { name: 'Tạo bộ' })).toBeDisabled();
    fireEvent.change(dialog().getByLabelText('Tên bộ mới'), { target: { value: '   ' } });
    expect(dialog().getByRole('button', { name: 'Tạo bộ' })).toBeDisabled();
    fireEvent.change(dialog().getByLabelText('Tên bộ mới'), { target: { value: 'Đọc báo' } });
    pick('Tạo bộ');
    expect(await screen.findByRole('link', { name: 'Đọc báo' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  test('đổi tên; tên quá dài báo lỗi và giữ tên cũ', async () => {
    await seedDeck(ctx.db, 'd2', 'Báo', 0);
    show();
    await menu('bộ Báo');
    pick('Đổi tên');
    fireEvent.change(dialog().getByLabelText('Tên mới'), { target: { value: 'x'.repeat(201) } });
    pick('Lưu tên');
    expect(await dialog().findByRole('alert')).toHaveTextContent(/200/);
    fireEvent.change(dialog().getByLabelText('Tên mới'), { target: { value: 'Đọc báo' } });
    pick('Lưu tên');
    expect(await screen.findByRole('link', { name: 'Đọc báo' })).toBeInTheDocument();
    expect((await ctx.db.decks.get('d2'))!.name).toBe('Đọc báo');
  });
  test('xoá bộ rỗng chỉ cần xác nhận', async () => {
    await seedDeck(ctx.db, 'd2', 'Rỗng', 0);
    show();
    await menu('bộ Rỗng');
    pick('Xoá bộ');
    fireEvent.click(dialog().getByRole('button', { name: 'Xoá bộ' }));
    await waitFor(async () => expect((await ctx.db.decks.get('d2'))!.deleted_at).not.toBeNull());
    await waitFor(() => expect(screen.queryByText('Rỗng')).toBeNull());
  });
  test('xoá bộ có thẻ: buộc chọn chuyển thẻ (kèm bộ đích, không gồm chính nó) hoặc xoá cả thẻ', async () => {
    await seedDeck(ctx.db, 'd2', 'Tạm', 0);
    await seedDeck(ctx.db, 'd3', 'Đích', 0);
    await addCard('a', 'd2');
    show();
    await menu('bộ Tạm');
    pick('Xoá bộ');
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
    await menu('bộ Tạm');
    pick('Xoá bộ');
    fireEvent.click(dialog().getByLabelText(/Xoá cả 1 thẻ/));
    fireEvent.click(dialog().getByRole('button', { name: 'Xoá bộ' }));
    await waitFor(async () => expect((await ctx.db.cards.get('a'))!.deleted_at).not.toBeNull());
  });
});

describe('tag', () => {
  test('tab trên điện thoại theo địa chỉ; bấm ⋮ có Xem thẻ đã lọc', async () => {
    await addCard('a', 'deck-chung', 'news');
    renderAt(<Decks store={ctx.store} />, ctx.services, '/decks?tab=tags');
    expect(await screen.findByRole('link', { name: 'Tag (1)' })).toHaveAttribute('aria-current', 'true');
    await menu('tag news');
    expect(dialog().getByRole('link', { name: 'Xem thẻ' })).toHaveAttribute('href', '/cards?tag=news');
  });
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
    await menu('tag news');
    pick('Đổi tên');
    fireEvent.change(dialog().getByLabelText('Tên tag mới'), { target: { value: 'it' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Đổi tên' }));
    await waitFor(async () => expect((await ctx.db.cards.get('a'))!.tags).toBe('it'));
    expect((await ctx.db.cards.get('b'))!.tags).toBe('it');
    await waitFor(() => expect(screen.queryByText('news')).toBeNull());
    await menu('tag it');
    pick('Xoá tag');
    fireEvent.click(dialog().getByRole('button', { name: 'Xoá tag' }));
    await waitFor(async () => expect((await ctx.db.cards.get('c'))!.tags).toBe(''));
    expect(await screen.findByText('Chưa có tag')).toBeInTheDocument();
  });
  test('tên tag có dấu phẩy bị từ chối với thông báo', async () => {
    await addCard('a', 'deck-chung', 'news');
    show();
    await menu('tag news');
    pick('Đổi tên');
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
