import { beforeEach, describe, expect, test, vi } from 'vitest';
import { adoptAccount } from '../src/lib/account';
import { createSync } from '../src/lib/sync';
import { makeServices, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const meta = async (key: string) => (await ctx.db.meta.get(key))?.value;

beforeEach(async () => {
  ctx = makeServices();
  await seedDeck(ctx.db);
  await ctx.db.outbox.put({ table: 'decks', id: 'deck-chung', row: {}, at: 1 });
  await ctx.db.meta.bulkPut([{ key: 'owner', value: 'a@x.com' }, { key: 'userId', value: 'cu' }, { key: 'seq', value: 40 }]);
});

describe('xoá tài khoản rồi đăng ký lại cùng email', () => {
  test('id tài khoản đổi: bỏ hết dữ liệu của tài khoản cũ, kể cả hàng đợi và mốc đồng bộ', async () => {
    expect(await adoptAccount(ctx.db, 'a@x.com', false, 'moi')).toBe(0);
    expect([await ctx.db.decks.count(), await ctx.db.outbox.count(), await meta('seq')]).toEqual([0, 0, undefined]);
    expect(await meta('userId')).toBe('moi');
  });
  test('cùng tài khoản (hết phiên rồi đăng nhập lại): giữ nguyên', async () => {
    await adoptAccount(ctx.db, 'A@x.com', false, 'cu');
    expect([await ctx.db.decks.count(), await ctx.db.outbox.count(), await meta('seq')]).toEqual([1, 1, 40]);
  });
  test('máy cài từ trước chưa biết id: đồng bộ sẽ ghi lại', async () => {
    const api = { push: vi.fn(async () => ({ ok: true, data: {} })), pull: async () => ({ ok: true as const, data: { seq: 41, items: [], more: false, userId: 'cu2' } }) };
    await createSync({ db: ctx.db, api: api as never, now: () => 1, onAuthLost: () => {} }).syncNow();
    expect(await meta('userId')).toBe('cu2');
  });
});
