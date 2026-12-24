import { readFileSync } from 'node:fs';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { EXTENSION_URL } from '../src/config';
import { makeServices, renderAt } from './helpers';

afterEach(() => vi.restoreAllMocks());

test('Hướng dẫn đọc được khi chưa đăng nhập, nút dẫn về đăng nhập (FR-34)', () => {
  renderAt(<AppRoutes />, makeServices({ token: null }).services, '/guide');
  expect(screen.getByRole('heading', { name: 'Hướng dẫn sử dụng' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: /flashcard-extension\.zip/ })).toHaveAttribute('href', EXTENSION_URL);
});

test('đã đăng nhập thì nút thành Về Hôm nay', () => {
  renderAt(<AppRoutes />, makeServices().services, '/guide');
  expect(screen.getByRole('link', { name: 'Về Hôm nay' })).toBeInTheDocument();
});

test('link tới một mục thì cuộn tới mục đó, và mọi mục trong mục lục đều có thật', () => {
  const scrolled: string[] = [];
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { scrolled.push(this.id); });
  renderAt(<AppRoutes />, makeServices({ token: null }).services, '/guide/gap-loi');
  expect(scrolled).toEqual(['gap-loi']);
  const links = within(screen.getByRole('navigation', { name: 'Mục lục' })).getAllByRole('link');
  expect(links).toHaveLength(7);
  for (const a of links) expect(document.getElementById(a.getAttribute('href')!.replace('/guide/', ''))).not.toBeNull();
  fireEvent.click(links[1]!);
  expect(scrolled.at(-1)).toBe('luu-tu');
});

test('chép địa chỉ trang extensions, chép lỗi thì nói rõ', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValueOnce().mockRejectedValueOnce(new Error('chặn'));
  renderAt(<AppRoutes />, makeServices({ token: null }).services, '/guide');
  fireEvent.click(screen.getByRole('button', { name: 'Chép chrome://extensions' }));
  expect(await screen.findByText('Đã chép')).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith('chrome://extensions');
  fireEvent.click(screen.getByRole('button', { name: 'Chép edge://extensions' }));
  expect(await screen.findByText('Không chép được')).toBeInTheDocument();
});

test('Cài đặt có lối vào Hướng dẫn và Giới thiệu', async () => {
  renderAt(<AppRoutes />, makeServices().services, '/settings');
  expect(await screen.findByRole('link', { name: 'Hướng dẫn sử dụng' })).toHaveAttribute('href', '/guide');
  expect(screen.getByRole('link', { name: 'Giới thiệu' })).toHaveAttribute('href', '/about/');
});

// The About page is plain HTML, so nothing else ties its links to the app.
test('trang Giới thiệu tải đúng extension và chỉ dẫn tới trang có thật (FR-33)', () => {
  const html = readFileSync('about/index.html', 'utf8');
  const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]!);
  expect(links.filter((l) => l.endsWith('.zip')).every((l) => l === EXTENSION_URL)).toBe(true);
  expect([...new Set(links.filter((l) => l.startsWith('/')))].sort()).toEqual(['/', '/#/guide', '/#/privacy']);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
});
