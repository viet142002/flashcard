import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { Login } from '../src/pages/Login';
import { session } from '../src/lib/session';
import type { Api } from '../src/lib/api';
import type { Reply } from '../src/types';

let credential!: (idToken: string) => void;
const renderGoogleButton = vi.fn((el: HTMLElement, cb: (t: string) => void) => { el.setAttribute('data-google', 'yes'); credential = cb; });
const make = (reply: Reply<{ token: string; user: { id: string; email: string } }> | Promise<never>) => {
  const api = { login: vi.fn(async () => reply) } as unknown as Api;
  const onSignedIn = vi.fn();
  const view = render(<Login api={api} session={session} adopt={async () => {}} onSignedIn={onSignedIn} renderGoogleButton={renderGoogleButton} />);
  return { api, onSignedIn, view };
};

beforeEach(() => { localStorage.clear(); renderGoogleButton.mockClear(); });

test('hiện tên app, giới thiệu, nút Google và liên kết quyền riêng tư', () => {
  const { view } = make({ ok: true, data: { token: 't', user: { id: 'u', email: 'e' } } });
  expect(screen.getByRole('heading', { name: 'Flashcard từ vựng' })).toBeInTheDocument();
  expect(view.container.querySelector('[data-google=yes]')).toBeTruthy();
  expect(screen.getByRole('link', { name: /quyền riêng tư/i })).toBeInTheDocument();
});

test('đăng nhập thành công: lưu token và gọi onSignedIn', async () => {
  const { api, onSignedIn } = make({ ok: true, data: { token: 'T', user: { id: 'u', email: 'a@x.com' } } });
  credential('idtok');
  await waitFor(() => expect(onSignedIn).toHaveBeenCalledOnce());
  expect(api.login).toHaveBeenCalledWith('idtok');
  expect(session.get()).toBe('T');
});

test.each([
  ['auth', /chưa được mời/i],
  ['offline', /mất mạng/i],
  ['server', /lỗi máy chủ/i],
] as const)('lỗi %s hiện thông báo và không lưu token', async (error, message) => {
  const { onSignedIn } = make({ ok: false, error });
  credential('idtok');
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(onSignedIn).not.toHaveBeenCalled();
  expect(session.get()).toBeNull();
});

test('trong lúc chờ có trạng thái đang tải', async () => {
  const { onSignedIn } = make(new Promise(() => {}) as Promise<never>);
  credential('idtok');
  expect(await screen.findByText(/đang đăng nhập/i)).toBeInTheDocument();
  expect(onSignedIn).not.toHaveBeenCalled();
});
