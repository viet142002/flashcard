import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Confirm } from '../src/components/Confirm';
import { State } from '../src/components/State';
import { Today } from '../src/pages/Today';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

beforeEach(() => { clock.now = 1_000_000; });

describe('State', () => {
  const view = (p: Partial<Parameters<typeof State>[0]> = {}) => render(
    <State loading={false} emptyView={<p>Chưa có gì</p>} {...p}><p>Nội dung</p></State>);
  test('đang tải: chỉ hiện chỉ báo tải', () => {
    view({ loading: true });
    expect(screen.getByRole('status')).toHaveTextContent(/đang tải/i);
    expect(screen.queryByText('Nội dung')).toBeNull();
  });
  test('lỗi: thông điệp và nút Thử lại', () => {
    const onRetry = vi.fn();
    view({ error: 'Không đọc được dữ liệu', onRetry });
    expect(screen.getByRole('alert')).toHaveTextContent('Không đọc được dữ liệu');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
  test('trống và bình thường', () => {
    view({ empty: true });
    expect(screen.getByText('Chưa có gì')).toBeInTheDocument();
    expect(screen.queryByText('Nội dung')).toBeNull();
    cleanupAndRender();
  });
  const cleanupAndRender = () => {
    document.body.innerHTML = '';
    view();
    expect(screen.getByText('Nội dung')).toBeInTheDocument();
  };
});

describe('Confirm', () => {
  const props = () => ({ title: 'Xoá thẻ?', body: 'Không hoàn tác sau 5 giây.', confirmLabel: 'Xoá', onConfirm: vi.fn(), onCancel: vi.fn() });
  test('đóng thì không hiện gì', () => {
    render(<Confirm open={false} {...props()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  test('xác nhận, Huỷ và Esc; tiêu điểm nằm trong hộp; danger đổi kiểu nút', () => {
    const p = props();
    render(<Confirm open danger {...p} />);
    const dialog = screen.getByRole('dialog', { name: 'Xoá thẻ?' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('button', { name: 'Xoá' })).toHaveClass('danger');
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    expect(p.onConfirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(p.onCancel).toHaveBeenCalledTimes(2);
  });
});

describe('Shell và đăng nhập', () => {
  test('ba mục điều hướng; mục đang mở có aria-current', async () => {
    const { services } = makeServices();
    renderAt(<AppRoutes />, services, '/cards');
    const nav = await screen.findByRole('navigation');
    expect(nav.querySelectorAll('a')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Thẻ' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Hôm nay' })).not.toHaveAttribute('aria-current');
  });
  test('chưa đăng nhập vào /cards bị đưa về màn đăng nhập', async () => {
    const { services } = makeServices({ token: null });
    renderAt(<AppRoutes />, services, '/cards');
    expect(await screen.findByRole('heading', { name: 'Flashcard từ vựng' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
  test('đã đăng nhập mà vào /login thì về Hôm nay', async () => {
    const { services } = makeServices();
    renderAt(<AppRoutes />, services, '/login');
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hôm nay' })).toHaveAttribute('aria-current', 'page');
  });
  test('đăng xuất ở nơi khác (token bị xoá) thì tự về màn đăng nhập', async () => {
    const { services, session } = makeServices();
    renderAt(<AppRoutes />, services, '/cards');
    await screen.findByRole('navigation');
    act(() => session.clear());
    expect(await screen.findByRole('heading', { name: 'Flashcard từ vựng' })).toBeInTheDocument();
  });
  test.each([
    [{ running: true, last: null }, /đang đồng bộ/i],
    [{ running: false, last: { ok: true, pushed: 0, pulled: 0 } }, /đã đồng bộ/i],
    [{ running: false, last: { ok: false, error: 'offline' } }, /mất mạng, sẽ đồng bộ sau/i],
  ] as const)('nhãn đồng bộ %#', async (status, label) => {
    const { services } = makeServices({ status: status as never });
    renderAt(<AppRoutes />, services, '/');
    expect(await screen.findByText(label)).toBeInTheDocument();
  });
});

describe('Today (khung)', () => {
  test('đếm thẻ đến hạn của thẻ chưa xoá; nút Bắt đầu ôn bị khoá', async () => {
    const { services, db } = makeServices();
    await seedDeck(db);
    const card = (id: string, deleted: number | null = null) => ({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: deleted, seq: 1 });
    const state = (card_id: string, due_at: number) => ({ card_id, state: 0, due_at, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 1, seq: 1 });
    await db.cards.bulkPut([card('a'), card('b'), card('c'), card('gone', 5)]);
    await db.reviewStates.bulkPut([state('a', 10), state('b', clock.now), state('c', clock.now + 1), state('gone', 10)]);
    renderAt(<Today db={db} now={() => clock.now} />, services);
    await waitFor(() => expect(screen.getByText(/2 thẻ đến hạn/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Bắt đầu ôn' })).toBeDisabled();
    expect(screen.getByText(/sắp có/i)).toBeInTheDocument();
  });
  test('chưa có thẻ nào: trạng thái trống hướng dẫn cài extension', async () => {
    const { services, db } = makeServices();
    renderAt(<Today db={db} now={() => clock.now} />, services);
    expect(await screen.findByText(/chưa có thẻ/i)).toBeInTheDocument();
  });
});
