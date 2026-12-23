import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Admin } from '../src/pages/Admin';
import { Settings } from '../src/pages/Settings';
import { makeServices, renderAt } from './helpers';

const ME = { email: 'boss@x.com', registered: true, aiLimit: 50, used: 3, blocked: false, admin: true };
const AN = { email: 'an@x.com', registered: false, aiLimit: 20, used: 25, blocked: false, admin: false };
const reply = (members: unknown[]) => ({ ok: true as const, data: { members, ai: { used: 28, capacity: 2900 } } });

function setup(members: unknown[] = [ME, AN]) {
  const s = makeServices();
  const list = vi.fn(async () => reply(members));
  const save = vi.fn(async () => ({ ok: true as const, data: {} }));
  Object.assign(s.api, { listMembers: list, saveMember: save });
  return { ...s, list, save };
}
const show = (s: ReturnType<typeof setup>) => renderAt(<Admin api={s.api} />, s.services, '/admin');
const row = async (email: string) => (await screen.findByText(email)).closest('li')!;

describe('quản trị (FR-28)', () => {
  test('tổng lượt AI hôm nay và lượt của từng người; hạ hạn mức dưới số đã dùng thì còn 0', async () => {
    show(setup());
    expect(await screen.findByTestId('ai-total')).toHaveTextContent('Đã dùng 28 lượt, còn khoảng 2.872 lượt');
    expect(await row('boss@x.com')).toHaveTextContent('Hôm nay dùng 3, còn 47');
    expect(await row('an@x.com')).toHaveTextContent('Hôm nay dùng 25, còn 0');
  });
  test('mời một email rồi tải lại danh sách', async () => {
    const s = setup();
    show(s);
    await row('an@x.com');
    fireEvent.change(screen.getByLabelText('Email được mời'), { target: { value: ' Moi@x.com ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mời' }));
    await waitFor(() => expect(s.save).toHaveBeenCalledWith({ email: 'Moi@x.com', blocked: false }));
    await waitFor(() => expect(s.list).toHaveBeenCalledTimes(2));
  });
  test('khoá phải xác nhận; admin không có nút khoá; người bị khoá mở lại được ngay', async () => {
    const s = setup([ME, AN, { ...AN, email: 'khoa@x.com', blocked: true }]);
    show(s);
    expect(within(await row('boss@x.com')).queryByRole('button', { name: /Khoá/ })).toBeNull();
    fireEvent.click(within(await row('an@x.com')).getByRole('button', { name: 'Khoá an@x.com' }));
    expect(s.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Khoá' }));
    await waitFor(() => expect(s.save).toHaveBeenCalledWith({ email: 'an@x.com', blocked: true }));
    fireEvent.click(within(await row('khoa@x.com')).getByRole('button', { name: 'Mở khoá khoa@x.com' }));
    await waitFor(() => expect(s.save).toHaveBeenCalledWith({ email: 'khoa@x.com', blocked: false }));
  });
  test('sửa hạn mức AI lưu khi rời ô; ngoài 0–500 thì báo và không gửi', async () => {
    const s = setup();
    show(s);
    const input = within(await row('an@x.com')).getByLabelText('Lượt AI mỗi ngày của an@x.com');
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: '900' } });
    fireEvent.blur(input);
    expect(s.save).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('0 đến 500');
    fireEvent.change(input, { target: { value: '80' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(s.save).toHaveBeenCalledWith({ email: 'an@x.com', aiLimit: 80 }));
  });
  test('lỗi thì có nút thử lại; không phải admin thì nói rõ; trống thì có lời nhắn', async () => {
    const s = setup([]);
    s.list.mockResolvedValueOnce({ ok: false, error: 'offline' } as never);
    show(s);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có ai trong danh sách.')).toBeInTheDocument();
    const other = setup();
    other.list.mockResolvedValue({ ok: false, error: 'auth' } as never);
    show(other);
    expect(await screen.findByText('Bạn không có quyền quản trị.')).toBeInTheDocument();
  });
  test('Cài đặt chỉ hiện mục Quản trị cho admin', async () => {
    const s = setup();
    const { unmount } = renderAt(<Settings api={s.api} db={s.db} sync={s.sync} session={s.session} onSignOut={() => {}} />, s.services, '/settings');
    expect(await screen.findByRole('link', { name: 'Quản trị' })).toHaveAttribute('href', '/admin');
    unmount();
    const other = setup();
    other.list.mockResolvedValue({ ok: false, error: 'auth' } as never);
    renderAt(<Settings api={other.api} db={other.db} sync={other.sync} session={other.session} onSignOut={() => {}} />, other.services, '/settings');
    await waitFor(() => expect(other.list).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: 'Quản trị' })).toBeNull();
  });
});
