import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { Cards } from '../src/pages/Cards';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
beforeEach(async () => {
  ctx = makeServices();
  await seedDeck(ctx.db);
  for (let i = 1; i <= 45; i++) {
    const word = `w${String(i).padStart(2, '0')}`;
    await ctx.db.cards.put({ id: word, deck_id: 'deck-chung', word, lemma: word, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '',
      meaning_source: 'ai', updated_at: 100 - i, deleted_at: null, seq: 1 });
  }
});
const show = () => renderAt(<Cards store={ctx.store} lookup={ctx.api.lookup} />, ctx.services);
const rows = () => screen.getAllByRole('listitem').length;

describe('phân trang danh sách thẻ', () => {
  test('mở từ một bộ (?deck=) thì lọc sẵn bộ đó', async () => {
    await seedDeck(ctx.db, 'd2', 'IELTS', 0);
    renderAt(<Cards store={ctx.store} lookup={ctx.api.lookup} />, ctx.services, '/cards?deck=d2');
    expect(await screen.findByText('Không có thẻ khớp.')).toBeInTheDocument();
  });
  test('mỗi trang 20 thẻ, đi tới và lui', async () => {
    show();
    expect(await screen.findByText('Trang 1 / 3, 45 thẻ')).toBeInTheDocument();
    expect(rows()).toBe(20);
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('Trang 3 / 3, 45 thẻ')).toBeInTheDocument();
    expect(rows()).toBe(5);
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
  });
  test('đổi bộ lọc thì về trang 1; một trang thì không hiện nút trang', async () => {
    show();
    await screen.findByText('Trang 1 / 3, 45 thẻ');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    fireEvent.change(screen.getByLabelText('Tìm từ hoặc nghĩa'), { target: { value: 'w4' } });
    expect(await screen.findByRole('link', { name: 'w40' })).toBeInTheDocument();
    expect(rows()).toBe(6);
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull();
  });
  test('xoá hết thẻ ở trang cuối thì lùi về trang trước', async () => {
    show();
    await screen.findByText('Trang 1 / 3, 45 thẻ');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    await ctx.store.deleteCards(screen.getAllByRole('link', { name: /^w\d/ }).map((l) => l.textContent!));
    expect(await screen.findByText('Trang 2 / 2, 40 thẻ')).toBeInTheDocument();
  });
});
