import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Cards } from '../src/pages/Cards';
import { Settings } from '../src/pages/Settings';
import { Today } from '../src/pages/Today';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const onSignOut = vi.fn();
const EXTENSION = 'https://github.com/viet142002/flashcard/releases/latest/download/flashcard-extension.zip';
const settings = () => renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={onSignOut} />, ctx.services);
const ask = async () => { settings(); fireEvent.click(screen.getByRole('button', { name: 'Xoá tài khoản' })); return within(await screen.findByRole('dialog')); };

beforeEach(async () => {
  onSignOut.mockClear();
  ctx = makeServices();
  ctx.session.set('T', 'a@x.com');
  await seedDeck(ctx.db);
});

describe('xoá tài khoản (FR-16)', () => {
  test('phải gõ đúng email; xong thì xoá dữ liệu trên máy và đăng xuất', async () => {
    const dialog = await ask();
    const confirm = dialog.getByRole('button', { name: 'Xoá vĩnh viễn' });
    expect(confirm).toBeDisabled();
    fireEvent.change(dialog.getByLabelText('Gõ email của bạn để xác nhận'), { target: { value: 'A@x.com ' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(onSignOut).toHaveBeenCalled());
    expect(ctx.api.deleteAccount).toHaveBeenCalledOnce();
    expect(ctx.session.get()).toBeNull();
    expect(await ctx.db.decks.count()).toBe(0);
  });
  test('máy chủ không xoá được thì giữ nguyên dữ liệu và báo lỗi', async () => {
    vi.mocked(ctx.api.deleteAccount).mockResolvedValue({ ok: false, error: 'offline' });
    const dialog = await ask();
    fireEvent.change(dialog.getByLabelText('Gõ email của bạn để xác nhận'), { target: { value: 'a@x.com' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Xoá vĩnh viễn' }));
    expect(await screen.findByText('Mất mạng, chưa xoá được tài khoản.')).toBeInTheDocument();
    expect(ctx.session.get()).toBe('T');
    expect(await ctx.db.decks.count()).toBe(1);
  });
});

test.each([['Hôm nay'], ['Thẻ']])('màn %s trống có link tải extension', async (screenName) => {
  renderAt(screenName === 'Thẻ' ? <Cards store={ctx.store} lookup={ctx.api.lookup} /> : <Today db={ctx.db} now={Date.now} />, ctx.services);
  expect(await screen.findByRole('link', { name: 'Tải extension' })).toHaveAttribute('href', EXTENSION);
});
