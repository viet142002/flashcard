import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { AppRoutes } from '../src/App';

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>);

test('route /settings hiện trang Cài đặt', () => {
  at('/settings');
  expect(screen.getByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
});

test('route lạ hiện Không tìm thấy kèm liên kết về Hôm nay', () => {
  at('/khong-co');
  expect(screen.getByText('Không tìm thấy')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Hôm nay' })).toHaveAttribute('href', '/');
});
