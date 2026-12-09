import { screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { AppRoutes } from '../src/App';
import { makeServices, renderAt } from './helpers';

test('route /settings hiện trang Cài đặt khi đã đăng nhập', async () => {
  const { services } = makeServices();
  renderAt(<AppRoutes />, services, '/settings');
  expect(await screen.findByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
});

test('route lạ hiện Không tìm thấy kèm liên kết về Hôm nay', async () => {
  const { services } = makeServices();
  renderAt(<AppRoutes />, services, '/khong-co');
  expect(await screen.findByText('Không tìm thấy')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Hôm nay' }).some((a) => a.getAttribute('href') === '/')).toBe(true);
});
