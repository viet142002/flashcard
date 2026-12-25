// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { Crash } from '../src/components/Crash';

afterEach(cleanup);

test('lỗi khi vẽ màn hình: báo tiếng Việt, có nút tải lại, không lộ stack', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => { throw new Error('secret detail'); };
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <Broken />, errorElement: <Crash /> }])} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Có lỗi xảy ra');
  expect(screen.getByRole('button', { name: 'Tải lại' })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('secret detail');
  vi.restoreAllMocks();
});
