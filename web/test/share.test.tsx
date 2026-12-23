import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Decks } from '../src/pages/Decks';
import { SharePage } from '../src/pages/Share';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const share = { id: 's1', deck_id: 'deck-chung', name: 'Chung', count: 1 };
beforeEach(async () => {
  ctx = makeServices();
  await seedDeck(ctx.db);
  await ctx.store.createCard({ deckId: 'deck-chung', word: 'bank', meanings: ['bờ'], ipa: '', example: '' });
});
const decks = () => renderAt(<Decks store={ctx.store} api={ctx.api} sync={ctx.sync} />, ctx.services);

describe('chia sẻ bộ (FR-27)', () => {
  const menu = async () => fireEvent.click(await screen.findByRole('button', { name: 'Thao tác với bộ Chung' }));
  const sheet = () => within(screen.getByRole('dialog'));

  test('đồng bộ trước rồi tạo link và hiện link ngay trong bảng thao tác', async () => {
    vi.mocked(ctx.api.listShares).mockResolvedValueOnce({ ok: true, data: { shares: [] } }).mockResolvedValue({ ok: true, data: { shares: [share] } });
    decks();
    await menu();
    fireEvent.click(sheet().getByRole('button', { name: 'Chia sẻ' }));
    expect(await sheet().findByLabelText('Link chia sẻ Chung')).toHaveValue(`${location.origin}/#/share/s1`);
    expect(ctx.sync.syncNow).toHaveBeenCalled();
    expect(ctx.api.createShare).toHaveBeenCalledWith('deck-chung');
    expect(screen.getByText('Đang chia sẻ')).toBeInTheDocument();
  });
  test('mất mạng thì không chia sẻ, báo lý do', async () => {
    vi.mocked(ctx.sync.syncNow).mockResolvedValue({ ok: false, error: 'offline' });
    decks();
    await menu();
    fireEvent.click(sheet().getByRole('button', { name: 'Chia sẻ' }));
    expect(await sheet().findByText('Cần mạng để chia sẻ bộ.')).toBeInTheDocument();
    expect(ctx.api.createShare).not.toHaveBeenCalled();
  });
  test('thu hồi phải xác nhận', async () => {
    vi.mocked(ctx.api.listShares).mockResolvedValue({ ok: true, data: { shares: [share] } });
    decks();
    await screen.findByText('Đang chia sẻ');
    await menu();
    fireEvent.click(sheet().getByRole('button', { name: 'Thu hồi link' }));
    expect(ctx.api.deleteShare).not.toHaveBeenCalled();
    fireEvent.click(sheet().getByRole('button', { name: 'Thu hồi' }));
    await waitFor(() => expect(ctx.api.deleteShare).toHaveBeenCalledWith('s1'));
  });
  test('link của bộ đã xoá vẫn hiện để thu hồi được', async () => {
    vi.mocked(ctx.api.listShares).mockResolvedValue({ ok: true, data: { shares: [{ id: 's9', deck_id: 'da-xoa', name: 'Cũ', count: 3 }] } });
    decks();
    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi link Cũ' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Thu hồi' }));
    await waitFor(() => expect(ctx.api.deleteShare).toHaveBeenCalledWith('s9'));
  });
  test('người nhận xem trước rồi thêm vào bộ cùng tên', async () => {
    vi.mocked(ctx.api.getShare).mockResolvedValue({ ok: true, data: { name: 'IT', cards: [{ word: 'cache', meanings: ['bộ đệm'], ipa: '', example: 'a cache' }] } });
    renderAt(<Routes><Route path="/share/:id" element={<SharePage store={ctx.store} api={ctx.api} />} /></Routes>, ctx.services, '/share/s1');
    expect(await screen.findByRole('heading', { name: 'IT' })).toBeInTheDocument();
    expect(screen.getByText('cache')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào kho của tôi' }));
    expect(await screen.findByText(/Đã thêm 1 từ/)).toBeInTheDocument();
    expect((await ctx.store.listDecks()).find((d) => d.name === 'IT')?.count).toBe(1);
  });
  test('link đã thu hồi thì báo lỗi', async () => {
    vi.mocked(ctx.api.getShare).mockResolvedValue({ ok: false, error: 'server' });
    renderAt(<Routes><Route path="/share/:id" element={<SharePage store={ctx.store} api={ctx.api} />} /></Routes>, ctx.services, '/share/x');
    expect(await screen.findByText(/Không mở được link/)).toBeInTheDocument();
  });
  test('mở link khi chưa đăng nhập: đăng nhập xong quay lại đúng link', async () => {
    const out = makeServices({ token: null });
    vi.mocked(out.api.getShare).mockResolvedValue({ ok: true, data: { name: 'IT', cards: [] } });
    renderAt(<AppRoutes />, out.services, '/share/s1');
    expect(await screen.findByRole('heading', { name: 'Flashcard từ vựng' })).toBeInTheDocument();
    out.session.set('T', 'a@x.com');
    expect(await screen.findByRole('heading', { name: 'IT' })).toBeInTheDocument();
  });
});
