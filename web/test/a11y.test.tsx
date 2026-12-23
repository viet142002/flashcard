import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Confirm } from '../src/components/Confirm';
import { makeServices, renderAt, seedDeck } from './helpers';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Mở</button>
      <Confirm open={open} title="Xoá?" body="b" confirmLabel="Xoá" onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />
    </>
  );
}

describe('hộp thoại', () => {
  test('là hộp thoại modal của trình duyệt, đóng xong trả focus về nút đã mở', () => {
    const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Mở' });
    opener.focus();
    fireEvent.click(opener);
    expect(modal).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog').tagName).toBe('DIALOG');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });
});

describe('mục đang chọn trên thanh điều hướng', () => {
  let ctx: ReturnType<typeof makeServices>;
  beforeEach(async () => { ctx = makeServices(); await seedDeck(ctx.db); });
  test.each([['/decks', 'Thẻ'], ['/import', 'Thẻ'], ['/review', 'Hôm nay']])('màn %s sáng mục %s', async (path, tab) => {
    renderAt(<AppRoutes />, ctx.services, path);
    expect(await screen.findByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
    expect(document.querySelectorAll('nav [aria-current]')).toHaveLength(1);
  });
});
