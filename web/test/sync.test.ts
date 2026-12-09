import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Api } from '../src/lib/api';
import { Db } from '../src/lib/db';
import { applyItems, createSync } from '../src/lib/sync';
import type { ApiError, Card, Reply, SyncItem } from '../src/types';

let db: Db;
let dbCount = 0;
let nowMs = 10_000;
const onAuthLost = vi.fn();
const pushes: SyncItem[][] = [];
let pushReplies: Reply<{ seq: number; applied: number; ignored: number }>[] = [];
let pullReplies: Reply<{ seq: number; items: SyncItem[]; more: boolean }>[] = [];
const pullSince: number[] = [];

const okPush = (): Reply<{ seq: number; applied: number; ignored: number }> => ({ ok: true, data: { seq: 1, applied: 1, ignored: 0 } });
const emptyPull = (seq = 0): Reply<{ seq: number; items: SyncItem[]; more: boolean }> => ({ ok: true, data: { seq, items: [], more: false } });
const api = {
  push: vi.fn(async (changes: SyncItem[]) => { pushes.push(changes); return pushReplies.shift() ?? okPush(); }),
  pull: vi.fn(async (since: number) => { pullSince.push(since); return pullReplies.shift() ?? emptyPull(since); }),
} as unknown as Api;
const make = () => createSync({ db, api, now: () => nowMs, onAuthLost });

const row = (i: number) => ({ table: 'cards' as const, id: `c${i}`, row: { id: `c${i}`, updated_at: i }, at: i });
const cardRow = (id: string, updated_at: number, extra: Partial<Card> = {}): Card => ({
  id, deck_id: 'd', word: 'w', lemma: 'w', meaning_vi: '["a"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '',
  meaning_source: 'dict', updated_at, deleted_at: null, seq: 5, ...extra });
const pageOf = (cards: Card[], seq: number, more = false): Reply<{ seq: number; items: SyncItem[]; more: boolean }> =>
  ({ ok: true, data: { seq, more, items: cards.map((c) => ({ table: 'cards' as const, row: { ...c } })) } });

beforeEach(() => {
  db = new Db(`sync-${++dbCount}`);
  nowMs = 10_000; pushes.length = 0; pullSince.length = 0; pushReplies = []; pullReplies = [];
  onAuthLost.mockClear(); vi.mocked(api.push).mockClear(); vi.mocked(api.pull).mockClear();
});

describe('đẩy', () => {
  test('45 mục → ba lô 20, 20, 5 theo thứ tự cũ nhất trước; chỉ xoá khỏi outbox sau khi API nhận', async () => {
    await db.outbox.bulkPut(Array.from({ length: 45 }, (_, i) => row(i + 1)));
    const r = await make().syncNow();
    expect(r).toMatchObject({ ok: true, pushed: 45 });
    expect(pushes.map((p) => p.length)).toEqual([20, 20, 5]);
    expect(pushes.flat().map((c) => (c.row as { id: string }).id)).toEqual(Array.from({ length: 45 }, (_, i) => `c${i + 1}`));
    expect(await db.outbox.count()).toBe(0);
  });
  test('mất mạng ở lô thứ hai: lô đầu đã xoá, phần còn lại giữ; chạy lại thì đẩy tiếp', async () => {
    await db.outbox.bulkPut(Array.from({ length: 45 }, (_, i) => row(i + 1)));
    pushReplies = [okPush(), { ok: false, error: 'offline' }];
    expect(await make().syncNow()).toEqual({ ok: false, error: 'offline' });
    expect(await db.outbox.count()).toBe(25);
    pushes.length = 0;
    expect(await make().syncNow()).toMatchObject({ ok: true, pushed: 25 });
    expect(pushes.map((p) => p.length)).toEqual([20, 5]);
    expect(await db.outbox.count()).toBe(0);
  });
  test('dòng bị sửa lại trong lúc đang đẩy không bị xoá mất: được đẩy tiếp ngay trong cùng lượt', async () => {
    await db.outbox.put(row(1));
    (api.push as ReturnType<typeof vi.fn>).mockImplementationOnce(async (c: SyncItem[]) => {
      pushes.push(c);
      await db.outbox.put({ ...row(1), row: { id: 'c1', updated_at: 99 }, at: 99 });
      return okPush();
    });
    await make().syncNow();
    expect(pushes.map((p) => (p[0].row as { updated_at: number }).updated_at)).toEqual([1, 99]);
    expect(await db.outbox.count()).toBe(0);
  });
  test('pendingCount bằng số dòng trong outbox', async () => {
    await db.outbox.bulkPut([row(1), row(2)]);
    expect(await make().pendingCount()).toBe(2);
  });
});

describe('kéo', () => {
  test('kéo từ mốc đã lưu, áp dụng vào bảng, lưu mốc mới, đọc hết các trang', async () => {
    await db.meta.put({ key: 'seq', value: 5 });
    pullReplies = [pageOf([cardRow('a', 10)], 7, true), pageOf([cardRow('b', 10)], 9, false)];
    const r = await make().syncNow();
    expect(r).toMatchObject({ ok: true, pulled: 2 });
    expect(pullSince).toEqual([5, 7]);
    expect((await db.meta.get('seq'))!.value).toBe(9);
    expect((await db.cards.toArray()).map((c) => c.id).sort()).toEqual(['a', 'b']);
    expect(typeof (await db.meta.get('lastSyncAt'))!.value).toBe('number');
  });
  test('more = true mãi với cùng mốc: dừng sau 50 trang và báo lỗi server', async () => {
    (api.pull as ReturnType<typeof vi.fn>).mockImplementation(async () => pageOf([], 3, true));
    expect(await make().syncNow()).toEqual({ ok: false, error: 'server' });
    expect(api.pull).toHaveBeenCalledTimes(50);
    (api.pull as ReturnType<typeof vi.fn>).mockImplementation(async (since: number) => { pullSince.push(since); return pullReplies.shift() ?? emptyPull(since); });
  });
  test('xoá mềm kéo về được áp dụng; review_logs chỉ thêm', async () => {
    await db.cards.put(cardRow('a', 5));
    await db.reviewLogs.put({ id: 'l1', card_id: 'a', rating: 3, mode: 'flip', reviewed_at: 1, seq: 1 });
    pullReplies = [{ ok: true, data: { seq: 4, more: false, items: [
      { table: 'cards', row: { ...cardRow('a', 20, { deleted_at: 20 }) } },
      { table: 'review_logs', row: { id: 'l1', card_id: 'a', rating: 1, mode: 'flip', reviewed_at: 2, seq: 2 } },
      { table: 'review_logs', row: { id: 'l2', card_id: 'a', rating: 4, mode: 'flip', reviewed_at: 3, seq: 3 } },
      { table: 'review_states', row: { card_id: 'a', state: 2, due_at: 9, last_review_at: 1, stability: 1, difficulty: 1, reps: 1, lapses: 0, updated_at: 4, seq: 4 } },
    ] } }];
    await make().syncNow();
    expect((await db.cards.get('a'))!.deleted_at).toBe(20);
    expect((await db.reviewLogs.get('l1'))!.rating).toBe(3);
    expect(await db.reviewLogs.get('l2')).toBeTruthy();
    expect((await db.reviewStates.get('a'))!.due_at).toBe(9);
  });
});

describe('xung đột (applyItems)', () => {
  const apply = (c: Card) => applyItems(db, [{ table: 'cards', row: { ...c } }]);
  test('không có thay đổi chờ: bản cũ hơn bị bỏ, bằng hoặc mới hơn được ghi', async () => {
    await db.cards.put(cardRow('a', 100, { word: 'local' }));
    expect(await apply(cardRow('a', 50, { word: 'old' }))).toBe(0);
    expect((await db.cards.get('a'))!.word).toBe('local');
    await apply(cardRow('a', 100, { word: 'same', seq: 9 }));
    expect((await db.cards.get('a'))!.word).toBe('same');
    await apply(cardRow('a', 200, { word: 'new' }));
    expect((await db.cards.get('a'))!.word).toBe('new');
  });
  test('đang có thay đổi chờ đẩy: bản kéo về bằng hoặc cũ hơn không ghi đè', async () => {
    await db.cards.put(cardRow('a', 100, { word: 'mine' }));
    await db.outbox.put({ table: 'cards', id: 'a', row: { id: 'a', updated_at: 100 }, at: 1 });
    await apply(cardRow('a', 100, { word: 'server-same' }));
    await apply(cardRow('a', 90, { word: 'server-older' }));
    expect((await db.cards.get('a'))!.word).toBe('mine');
    expect(await db.outbox.count()).toBe(1);
  });
  test('bản kéo về mới hơn hẳn thắng bản chờ đẩy và gỡ dòng outbox', async () => {
    await db.cards.put(cardRow('a', 100, { word: 'mine' }));
    await db.outbox.put({ table: 'cards', id: 'a', row: { id: 'a', updated_at: 100 }, at: 1 });
    await apply(cardRow('a', 150, { word: 'server' }));
    expect((await db.cards.get('a'))!.word).toBe('server');
    expect(await db.outbox.count()).toBe(0);
  });
  test('push thất bại thì không kéo (không áp dụng trạng thái server khi còn thay đổi chưa đẩy)', async () => {
    await db.outbox.put(row(1));
    pushReplies = [{ ok: false, error: 'offline' }];
    pullReplies = [pageOf([cardRow('z', 10)], 8)];
    await make().syncNow();
    expect(await db.cards.get('z')).toBeUndefined();
    expect(api.pull).not.toHaveBeenCalled();
  });
});

describe('chạy song song, hết phiên, hẹn giờ', () => {
  test('hai lần syncNow cùng lúc chỉ chạy một lượt, API không nhận push trùng', async () => {
    await db.outbox.put(row(1));
    let release!: () => void;
    (api.push as ReturnType<typeof vi.fn>).mockImplementationOnce((c: SyncItem[]) => new Promise((r) => { pushes.push(c); release = () => r(okPush()); }));
    const sync = make();
    const a = sync.syncNow(); const b = sync.syncNow();
    await vi.waitFor(() => expect(pushes).toHaveLength(1));
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra).toEqual(rb);
    expect(api.push).toHaveBeenCalledTimes(1);
  });
  test.each(['push', 'pull'] as const)('API trả auth ở %s: onAuthLost một lần, dữ liệu và outbox còn nguyên', async (where) => {
    await db.cards.put(cardRow('a', 1));
    await db.outbox.put(row(1));
    const err: Reply<never> = { ok: false, error: 'auth' as ApiError };
    if (where === 'push') pushReplies = [err as never]; else pullReplies = [err as never];
    const r = await make().syncNow();
    expect(r).toEqual({ ok: false, error: 'auth' });
    expect(onAuthLost).toHaveBeenCalledOnce();
    expect(await db.cards.count()).toBe(1);
    expect(await db.outbox.count()).toBe(where === 'push' ? 1 : 0);
  });
});

describe('start()', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }); });
  afterEach(() => { vi.useRealTimers(); });

  test('đồng bộ ngay, khi focus, khi online, mỗi 60 giây; sau khi huỷ thì dừng', async () => {
    const sync = make();
    const spy = vi.spyOn(sync, 'syncNow');
    const stop = sync.start();
    expect(spy).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    expect(spy).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(spy).toHaveBeenCalledTimes(4);
    stop();
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(spy).toHaveBeenCalledTimes(4);
  });
  test('thay đổi cục bộ được đồng bộ sau 1 giây và gom thành một lần', async () => {
    const sync = make();
    const spy = vi.spyOn(sync, 'syncNow');
    const stop = sync.start();
    spy.mockClear();
    await db.outbox.put(row(1));
    await db.outbox.put(row(2));
    await vi.advanceTimersByTimeAsync(999);
    expect(spy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe('trạng thái đồng bộ', () => {
  test('subscribe nhận running true rồi false kèm kết quả cuối', async () => {
    const sync = make();
    const seen: string[] = [];
    const off = sync.subscribe(() => { const s = sync.getStatus(); seen.push(`${s.running}:${s.last ? (s.last.ok ? 'ok' : s.last.error) : '-'}`); });
    expect(sync.getStatus()).toEqual({ running: false, last: null });
    await sync.syncNow();
    expect(seen).toEqual(['true:-', 'false:ok']);
    pushReplies = [];
    await db.outbox.put(row(1));
    pushReplies = [{ ok: false, error: 'offline' }];
    await sync.syncNow();
    expect(sync.getStatus()).toEqual({ running: false, last: { ok: false, error: 'offline' } });
    off();
    await sync.syncNow();
    expect(seen).toHaveLength(4);
  });
});
