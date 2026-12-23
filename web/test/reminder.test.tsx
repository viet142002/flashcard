import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { disableReminder, refreshReminder } from '../src/lib/reminder';
import { Settings } from '../src/pages/Settings';
import { makeServices, renderAt } from './helpers';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';

function browser({ permission = 'granted' } = {}) {
  let sub: { endpoint: string; unsubscribe(): Promise<boolean> } | null = null;
  const unsubscribe = vi.fn(async () => { sub = null; return true; });
  const subscribe = vi.fn(async (_: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => (sub = { endpoint: ENDPOINT, unsubscribe }));
  const registration = { pushManager: { subscribe, getSubscription: async () => sub } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission, requestPermission: vi.fn(async () => permission) });
  return { subscribe, unsubscribe };
}
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'serviceWorker'); });

function setup() {
  const s = makeServices();
  const api = { reminderKey: vi.fn(async () => ({ ok: true as const, data: { key: 'BAEC' } })), saveReminder: vi.fn(async () => ({ ok: true as const, data: {} })), deleteReminder: vi.fn(async () => ({ ok: true as const, data: {} })) };
  Object.assign(s.api, api);
  return { ...s, ...api };
}
const show = (s: ReturnType<typeof setup>) => renderAt(<Settings api={s.api} db={s.db} sync={s.sync} session={s.session} onSignOut={() => {}} />, s.services, '/settings');
const toggle = () => screen.findByRole('switch', { name: 'Nhắc hằng ngày' }) as Promise<HTMLInputElement>;
const tz = new Date().getTimezoneOffset();

describe('nhắc ôn trên web (FR-14)', () => {
  test('bật: xin quyền, đăng ký đẩy, gửi giờ và múi giờ; đổi giờ thì gửi lại; tắt thì huỷ', async () => {
    const b = browser();
    const s = setup();
    show(s);
    fireEvent.click(await toggle());
    await waitFor(() => expect(s.saveReminder).toHaveBeenCalledWith({ endpoint: ENDPOINT, minute: 1200, tz }));
    expect(b.subscribe.mock.calls[0]![0].userVisibleOnly).toBe(true);
    expect([...b.subscribe.mock.calls[0]![0].applicationServerKey]).toEqual([4, 1, 2]);
    await waitFor(async () => expect((await toggle()).disabled).toBe(false));
    expect((await toggle()).checked).toBe(true);
    fireEvent.change(screen.getByLabelText('Giờ nhắc'), { target: { value: '435' } });
    await waitFor(() => expect(s.saveReminder).toHaveBeenLastCalledWith({ endpoint: ENDPOINT, minute: 435, tz }));
    expect(screen.getByRole('option', { name: '07:15' })).toBeInTheDocument();
    await waitFor(async () => expect((await toggle()).disabled).toBe(false));
    fireEvent.click(await toggle());
    await waitFor(() => expect(s.deleteReminder).toHaveBeenCalledWith(ENDPOINT));
    expect(b.unsubscribe).toHaveBeenCalled();
    await waitFor(async () => expect((await toggle()).checked).toBe(false));
  });
  test('từ chối quyền thì nói cách mở lại, không đăng ký', async () => {
    const b = browser({ permission: 'denied' });
    const s = setup();
    show(s);
    fireEvent.click(await toggle());
    expect(await screen.findByText(/đang chặn thông báo/)).toBeInTheDocument();
    expect(b.subscribe).not.toHaveBeenCalled();
    expect((await toggle()).checked).toBe(false);
  });
  test('máy chủ không nhận thì công tắc vẫn tắt', async () => {
    browser();
    const s = setup();
    s.saveReminder.mockResolvedValue({ ok: false, error: 'offline' } as never);
    show(s);
    fireEvent.click(await toggle());
    expect(await screen.findByText('Mất mạng, chưa lưu được.')).toBeInTheDocument();
    expect((await toggle()).checked).toBe(false);
  });
  test('công tắc và giờ đổi ngay khi chọn, khoá đến khi xong; thành công thì không báo gì, lỗi thì trả lại và báo', async () => {
    browser();
    const s = setup();
    let finish!: (r: unknown) => void;
    s.saveReminder.mockImplementation(() => new Promise((done) => { finish = done; }) as never);
    show(s);
    const time = () => screen.getByLabelText('Giờ nhắc') as HTMLSelectElement;
    fireEvent.click(await toggle());
    expect((await toggle()).checked).toBe(true);
    expect((await toggle()).disabled).toBe(true);
    await waitFor(() => expect(s.saveReminder).toHaveBeenCalledOnce());
    finish({ ok: true, data: {} });
    await waitFor(async () => expect((await toggle()).disabled).toBe(false));
    expect((await toggle()).checked).toBe(true);
    expect(screen.queryByText('Đã lưu.')).toBeNull();
    fireEvent.change(time(), { target: { value: '435' } });
    expect(time().value).toBe('435');
    expect(time().disabled).toBe(true);
    await waitFor(() => expect(s.saveReminder).toHaveBeenCalledTimes(2));
    finish({ ok: false, error: 'offline' });
    expect(await screen.findByText('Mất mạng, chưa lưu được.')).toBeInTheDocument();
    expect(time().value).toBe('1200');
    expect((await toggle()).checked).toBe(true);
  });
  test('trình duyệt không hỗ trợ thì chỉ có lời hướng dẫn', async () => {
    show(setup());
    expect(await screen.findByText(/chưa nhận được thông báo đẩy/)).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Nhắc hằng ngày' })).toBeNull();
  });
  test('mở app thì gửi lại múi giờ; chưa bật thì không làm gì; đăng xuất huỷ đăng ký', async () => {
    const b = browser();
    const s = setup();
    await refreshReminder(s.api, s.db);
    expect(s.saveReminder).not.toHaveBeenCalled();
    await s.db.meta.put({ key: 'reminder', value: { minute: 435, endpoint: ENDPOINT } });
    await refreshReminder(s.api, s.db);
    expect(s.saveReminder).toHaveBeenCalledWith({ endpoint: ENDPOINT, minute: 435, tz });
    await disableReminder(s.api, s.db);
    expect(b.unsubscribe).toHaveBeenCalled();
    expect(await s.db.meta.get('reminder')).toBeUndefined();
  });
});
