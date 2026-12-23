import { readFileSync } from 'node:fs';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Cards } from '../src/pages/Cards';
import { Settings } from '../src/pages/Settings';
import { Today } from '../src/pages/Today';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const add = async (word: string, lapses = 0, reps = 0, due = 0) => {
  await ctx.db.cards.put({ id: word, deck_id: 'deck-chung', word, lemma: word, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: word, state: 2, due_at: due || Date.now() + 9e8, last_review_at: 1, stability: 3, difficulty: 5, reps, lapses, updated_at: 1, seq: 1 });
};
beforeEach(async () => { ctx = makeServices(); await seedDeck(ctx.db); });

test('không viền: style không còn đường kẻ hay viền khối', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  expect(css).not.toMatch(/1px solid var\(--(line|control)\)/);
});

describe('danh sách thẻ', () => {
  const show = () => renderAt(<Cards store={ctx.store} lookup={ctx.api.lookup} />, ctx.services);
  test('chip lọc nhanh: đến hạn, mới, hay quên', async () => {
    await add('den', 0, 2, 1); await add('moi'); await add('quen', 3, 2);
    show();
    await screen.findByText('den');
    expect(screen.getByRole('button', { name: 'Tất cả 3' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Đến hạn 1' }));
    await waitFor(() => expect(screen.queryByText('moi')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Hay quên' }));
    await waitFor(() => expect(screen.getByText('quen')).toBeInTheDocument());
    expect(screen.queryByText('den')).toBeNull();
  });
  test('ô tích chỉ hiện ở chế độ chọn, mở từ menu; Xong thì thoát', async () => {
    await add('a');
    show();
    await screen.findByRole('link', { name: 'a' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thao tác' }));
    const menu = within(screen.getByRole('dialog'));
    expect(menu.getByRole('link', { name: 'Bộ thẻ và tag' })).toBeInTheDocument();
    expect(menu.getByRole('link', { name: 'Nhập và xuất' })).toBeInTheDocument();
    fireEvent.click(menu.getByRole('button', { name: 'Chọn nhiều' }));
    fireEvent.click(screen.getByLabelText('Chọn a'));
    expect(screen.getByText('Đã chọn 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

test('Hôm nay: hai số tóm tắt, thống kê đầy đủ nằm trong mục mở rộng', async () => {
  await add('mai', 0, 2, Date.now() + 86_400_000);
  renderAt(<Today db={ctx.db} now={Date.now} />, ctx.services);
  expect(await screen.findByText('Ngày mai')).toBeInTheDocument();
  expect(screen.getByText('Xem thống kê đầy đủ').closest('details')).not.toBeNull();
});

test('Cài đặt: nút − và + lưu ngay số thẻ mới', async () => {
  ctx.session.set('T', 'a@x.com');
  renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={vi.fn()} />, ctx.services);
  await waitFor(() => expect(screen.getByLabelText('Số thẻ mới mỗi ngày')).toHaveValue(20));
  fireEvent.click(screen.getByRole('button', { name: 'Thêm một thẻ mới' }));
  await waitFor(() => expect(ctx.api.saveSettings).toHaveBeenCalledWith({ newPerDay: 21 }));
});
