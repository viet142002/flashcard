import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { adoptAccount } from '../src/lib/account';
import { Login } from '../src/pages/Login';
import { Settings } from '../src/pages/Settings';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const onSignOut = vi.fn();
const show = () => renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={onSignOut} />, ctx.services);

beforeEach(async () => {
  onSignOut.mockClear();
  ctx = makeServices();
  ctx.session.set('T', 'a@x.com');
  await seedDeck(ctx.db);
});

describe('Cài đặt (A9)', () => {
  test('hiện email, lượt AI, lần đồng bộ cuối và ghi nguồn từ điển', async () => {
    vi.mocked(ctx.api.summary).mockResolvedValue({ ok: true, data: { due: 0, aiRemaining: 43, aiLimit: 50, recent: [] } });
    await ctx.db.meta.put({ key: 'lastSyncAt', value: Date.UTC(2026, 11, 10, 3) });
    show();
    expect(screen.getByText('a@x.com')).toBeInTheDocument();
    expect(await screen.findByText(/đã dùng 7, còn 43/i)).toBeInTheDocument();
    expect(await screen.findByText(/đồng bộ lần cuối: .*2026/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /english-vietnamese-dictionary/i })).toHaveAttribute('href', 'https://github.com/skypediacode/english-vietnamese-dictionary');
    expect(screen.getByText(/CC BY-SA 4\.0/)).toBeInTheDocument();
  });
  test('hạn mức riêng: số đã dùng tính theo aiLimit', async () => {
    vi.mocked(ctx.api.summary).mockResolvedValue({ ok: true, data: { due: 0, aiRemaining: 150, aiLimit: 200, recent: [] } });
    show();
    expect(await screen.findByText('Đã dùng 50, còn 150.')).toBeInTheDocument();
  });
  test('máy chủ cũ không trả aiLimit: chỉ hiện số còn lại', async () => {
    vi.mocked(ctx.api.summary).mockResolvedValue({ ok: true, data: { due: 0, aiRemaining: 150, recent: [] } });
    show();
    expect(await screen.findByText('Còn 150 lượt.')).toBeInTheDocument();
  });
  test('mất mạng khi lấy lượt AI: báo Không tải được, phần khác vẫn hiện', async () => {
    vi.mocked(ctx.api.summary).mockResolvedValue({ ok: false, error: 'offline' });
    show();
    expect(await screen.findByText(/không tải được/i)).toBeInTheDocument();
    expect(screen.getByText('a@x.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument();
  });
  test('Đồng bộ ngay gọi syncNow và hiện kết quả', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }));
    expect(await screen.findByText('Đồng bộ xong.')).toBeInTheDocument();
    expect(ctx.sync.syncNow).toHaveBeenCalledOnce();
    vi.mocked(ctx.sync.syncNow).mockResolvedValue({ ok: false, error: 'offline' });
    fireEvent.click(screen.getByRole('button', { name: 'Đồng bộ ngay' }));
    expect(await screen.findByText(/mất mạng/i)).toBeInTheDocument();
  });
  test('đăng xuất khi còn thay đổi chưa đồng bộ: hỏi lại; Huỷ giữ nguyên; xác nhận thì xoá dữ liệu', async () => {
    vi.mocked(ctx.sync.pendingCount).mockResolvedValue(3);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(ctx.session.get()).toBe('T');
    expect(await ctx.db.decks.count()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Vẫn đăng xuất' }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledOnce());
    expect(ctx.session.get()).toBeNull();
    expect(await ctx.db.decks.count()).toBe(0);
  });
  test('không còn gì chờ: đăng xuất ngay, xoá token và dữ liệu cục bộ', async () => {
    await ctx.db.meta.put({ key: 'seq', value: 9 });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledOnce());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ctx.session.get()).toBeNull();
    expect(ctx.session.email()).toBeNull();
    expect(await ctx.db.decks.count()).toBe(0);
    expect(await ctx.db.meta.count()).toBe(0);
  });
  test('Xoá tài khoản bị khoá kèm chú thích', () => {
    show();
    expect(screen.getByRole('button', { name: 'Xoá tài khoản' })).toBeDisabled();
    expect(screen.getByText(/có ở bản phát hành/i)).toBeInTheDocument();
  });
  test('route /settings dùng màn Cài đặt thật', async () => {
    renderAt(<AppRoutes />, ctx.services, '/settings');
    expect(await screen.findByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument();
  });
});

describe('đổi tài khoản trên cùng trình duyệt', () => {
  const seedLocal = async () => {
    await ctx.db.outbox.put({ table: 'cards', id: 'x', row: { id: 'x' }, at: 1 });
    await ctx.db.meta.put({ key: 'seq', value: 5 });
  };
  test('cùng email giữ dữ liệu; email khác thì xoá sạch để không đẩy thẻ sang tài khoản mới', async () => {
    await adoptAccount(ctx.db, 'a@x.com');
    await seedLocal();
    await adoptAccount(ctx.db, 'A@x.com');
    expect(await ctx.db.outbox.count()).toBe(1);
    await adoptAccount(ctx.db, 'b@x.com', true);
    expect(await ctx.db.outbox.count()).toBe(0);
    expect(await ctx.db.decks.count()).toBe(0);
    expect(await ctx.db.meta.get('seq')).toBeUndefined();
    expect((await ctx.db.meta.get('owner'))!.value).toBe('b@x.com');
  });
  test('Login dọn dữ liệu xong mới lưu token (đồng bộ chỉ chạy sau đó)', async () => {
    ctx.session.clear();
    const order: string[] = [];
    let credential!: (t: string) => void;
    vi.mocked(ctx.api.login).mockResolvedValue({ ok: true, data: { token: 'N', user: { id: 'u', email: 'b@x.com' } } });
    render(<Login api={ctx.api} session={ctx.session} onSignedIn={() => order.push('signed-in')} renderGoogleButton={(_el, cb) => { credential = cb; }}
      adopt={async (email) => { await Promise.resolve(); order.push(`adopt:${email}:${ctx.session.get()}`); return 0; }} />);
    credential('idtok');
    await waitFor(() => expect(order).toEqual(['adopt:b@x.com:null', 'signed-in']));
    expect(ctx.session.get()).toBe('N');
    expect(ctx.session.email()).toBe('b@x.com');
  });
});
