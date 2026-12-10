import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { adoptAccount } from '../src/lib/account';
import { createSync } from '../src/lib/sync';
import { Login } from '../src/pages/Login';
import { Settings } from '../src/pages/Settings';
import type { SyncItem } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
beforeEach(async () => { clock.now = 1_000_000; ctx = makeServices(); await seedDeck(ctx.db); });

// Behaves like the API: a row pointing at a deck or card that is neither stored nor in the same batch rejects the batch.
function strictServer() {
  const decks = new Set(['deck-chung']);
  const cards = new Set<string>();
  return vi.fn(async (changes: SyncItem[]) => {
    const inBatch = (t: string) => new Set(changes.filter((c) => c.table === t).map((c) => c.row.id as string));
    const d = inBatch('decks'), k = inBatch('cards');
    for (const { table, row } of changes) {
      if (table === 'cards' && !decks.has(row.deck_id as string) && !d.has(row.deck_id as string)) return { ok: false as const, error: 'server' as const };
      if (table === 'review_states' && !cards.has(row.card_id as string) && !k.has(row.card_id as string)) return { ok: false as const, error: 'server' as const };
    }
    d.forEach((x) => decks.add(x)); k.forEach((x) => cards.add(x));
    return { ok: true as const, data: { seq: 1, applied: changes.length, ignored: 0 } };
  });
}
const syncWith = (push: ReturnType<typeof strictServer>) => createSync({
  db: ctx.db, now: () => clock.now, onAuthLost: () => {},
  api: { ...ctx.api, push, pull: async () => ({ ok: true as const, data: { seq: 0, items: [], more: false } }) },
});
const make = (n: number, deckId = 'deck-chung') => Promise.all([]).then(async () => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await ctx.store.createCard({ deckId, word: `w${i}`, meanings: ['a'], ipa: '', example: '' }));
  return out;
});

describe('thứ tự đẩy', () => {
  test('sửa thẻ tạo khi offline không làm review_state đi trước thẻ của nó', async () => {
    const [first] = await make(1);
    await make(10);
    await ctx.store.saveCard({ ...first, word: 'edited' });
    expect(await syncWith(strictServer()).syncNow()).toMatchObject({ ok: true });
    expect(await ctx.db.outbox.count()).toBe(0);
  });
  test('đổi tên bộ mới tạo, và chuyển thẻ cũ sang bộ mới tạo sau: bộ vẫn được gửi trước', async () => {
    const old = await make(12);
    const deck = await ctx.store.createDeck('Mới');
    await ctx.store.moveCards([old[0].id], deck.id);
    await make(10, deck.id);
    await ctx.store.renameDeck(deck.id, 'Tên khác');
    expect(await syncWith(strictServer()).syncNow()).toMatchObject({ ok: true });
    expect(await ctx.db.outbox.count()).toBe(0);
  });
});

describe('dừng đồng bộ', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }); });
  afterEach(() => { vi.useRealTimers(); });
  test('sau khi huỷ, ghi vào outbox không còn kích hoạt đồng bộ', async () => {
    const sync = syncWith(strictServer());
    const spy = vi.spyOn(sync, 'syncNow');
    sync.start()();
    sync.start()();
    spy.mockClear();
    await ctx.db.outbox.put({ table: 'cards', id: 'x', row: { id: 'x' }, at: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(spy).not.toHaveBeenCalled();
  });
});

test('đổi tên tag làm quá 500 ký tự bị từ chối và không ghi gì (một dòng sai sẽ chặn cả hàng đợi)', async () => {
  const [c] = await make(1);
  await ctx.store.saveCard({ ...c, tags: `a, ${'t'.repeat(492)}` });
  await ctx.db.outbox.clear();
  await expect(ctx.store.renameTag('a', 'b'.repeat(64))).rejects.toThrow(/500/);
  expect(await ctx.db.outbox.count()).toBe(0);
  expect((await ctx.db.cards.get(c.id))!.tags.startsWith('a,')).toBe(true);
});

describe('tài khoản khác đăng nhập khi còn thay đổi chưa đồng bộ', () => {
  const pending = async () => {
    await adoptAccount(ctx.db, 'a@x.com');
    await make(1);
  };
  test('adoptAccount không tự xoá: trả số thay đổi đang chờ; chỉ xoá khi được đồng ý', async () => {
    await pending();
    expect(await adoptAccount(ctx.db, 'b@x.com')).toBe(2);
    expect(await ctx.db.outbox.count()).toBe(2);
    expect(await adoptAccount(ctx.db, 'b@x.com', true)).toBe(0);
    expect(await ctx.db.outbox.count()).toBe(0);
  });
  const login = async () => {
    await pending();
    ctx.session.clear();
    let credential!: (t: string) => void;
    vi.mocked(ctx.api.login).mockResolvedValue({ ok: true, data: { token: 'N', user: { id: 'u', email: 'b@x.com' } } });
    render(<Login api={ctx.api} session={ctx.session} onSignedIn={() => {}} renderGoogleButton={(_el, cb) => { credential = cb; }}
      adopt={(email, discard) => adoptAccount(ctx.db, email, discard)} />);
    credential('idtok');
    return screen.findByRole('dialog');
  };
  test('màn đăng nhập hỏi lại; Huỷ thì không đăng nhập và giữ nguyên dữ liệu', async () => {
    const dialog = await login();
    expect(dialog).toHaveTextContent('2');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(ctx.session.get()).toBeNull();
    expect(await ctx.db.outbox.count()).toBe(2);
  });
  test('đồng ý thì xoá dữ liệu cũ rồi mới đăng nhập', async () => {
    const dialog = await login();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá và đăng nhập' }));
    await waitFor(() => expect(ctx.session.get()).toBe('N'));
    expect(await ctx.db.outbox.count()).toBe(0);
  });
});

test('đăng xuất dừng phiên trước rồi mới xoá dữ liệu (đồng bộ không kéo dữ liệu cũ về sau khi xoá)', async () => {
  ctx.session.set('T', 'a@x.com');
  let decksWhenSessionEnded: Promise<number> | null = null;
  ctx.session.onChange(() => { if (!ctx.session.get()) decksWhenSessionEnded = ctx.db.decks.count(); });
  const onSignOut = vi.fn();
  renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={onSignOut} />, ctx.services);
  fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
  await waitFor(() => expect(onSignOut).toHaveBeenCalled());
  expect(await decksWhenSessionEnded).toBe(1);
  expect(await ctx.db.decks.count()).toBe(0);
});
