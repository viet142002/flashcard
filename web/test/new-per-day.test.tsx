import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { todayPlan } from '../src/lib/study';
import { createSync } from '../src/lib/sync';
import { Settings } from '../src/pages/Settings';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const show = () => renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={vi.fn()} />, ctx.services);
const field = () => screen.getByLabelText('Số thẻ mới mỗi ngày');
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu số thẻ mới' }));

beforeEach(async () => {
  ctx = makeServices();
  await seedDeck(ctx.db);
  for (let i = 0; i < 30; i++) await ctx.db.cards.put({ id: `c${i}`, deck_id: 'deck-chung', word: `w${i}`, lemma: `w${i}`, meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: i, deleted_at: null, seq: 1 });
});

describe('thẻ mới mỗi ngày (FR-25)', () => {
  test('hàng đợi theo số đã chọn, mặc định 20', async () => {
    expect((await todayPlan(ctx.db, Date.now())).fresh).toBe(20);
    await ctx.db.meta.put({ key: 'newPerDay', value: 7 });
    expect((await todayPlan(ctx.db, Date.now())).fresh).toBe(7);
  });
  test('đồng bộ lấy số trên máy chủ; máy chủ cũ không gửi thì giữ nguyên', async () => {
    let newPerDay: number | undefined = 4;
    const api = { push: vi.fn(), pull: async () => ({ ok: true as const, data: { seq: 0, items: [], more: false, newPerDay } }) };
    const sync = createSync({ db: ctx.db, api: api as never, now: () => 1, onAuthLost: () => {} });
    await sync.syncNow();
    expect((await ctx.db.meta.get('newPerDay'))?.value).toBe(4);
    newPerDay = undefined;
    await sync.syncNow();
    expect((await ctx.db.meta.get('newPerDay'))?.value).toBe(4);
  });
  test('để trống ô rồi bấm Lưu thì không lưu thành 0', async () => {
    show();
    await waitFor(() => expect(field()).toHaveValue(20));
    fireEvent.change(field(), { target: { value: '' } });
    save();
    expect(await screen.findByText('Nhập số từ 0 đến 100.')).toBeInTheDocument();
    expect(ctx.api.saveSettings).not.toHaveBeenCalled();
  });
  test('Cài đặt: lưu lên máy chủ rồi mới đổi trên máy; lỗi thì báo và giữ số cũ', async () => {
    show();
    await waitFor(() => expect(field()).toHaveValue(20));
    fireEvent.change(field(), { target: { value: '5' } });
    save();
    expect(await screen.findByText('Đã lưu.')).toBeInTheDocument();
    expect(ctx.api.saveSettings).toHaveBeenCalledWith({ newPerDay: 5 });
    expect((await ctx.db.meta.get('newPerDay'))?.value).toBe(5);
    vi.mocked(ctx.api.saveSettings).mockResolvedValueOnce({ ok: false, error: 'offline' });
    fireEvent.change(field(), { target: { value: '9' } });
    save();
    expect(await screen.findByText('Mất mạng, chưa lưu được.')).toBeInTheDocument();
    expect((await ctx.db.meta.get('newPerDay'))?.value).toBe(5);
  });
});
