import { readFileSync } from 'node:fs';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { addBundle, parseStarter } from '../src/lib/bundle';
import { todayPlan } from '../src/lib/study';
import { MAX_ROWS } from '../src/lib/transfer';
import { ImportPage } from '../src/pages/Import';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
beforeEach(async () => { ctx = makeServices(); await seedDeck(ctx.db); });
const FILE = 'word,meaning,ipa,example,tags\r\n"bank","ngân hàng","/x/","the bank","thông dụng"\r\n';

describe('bộ từ thông dụng (FR-26)', () => {
  test('file đi kèm: 500–1000 từ, đủ nghĩa và ví dụ, không trùng, gắn tag', () => {
    const rows = parseStarter(readFileSync('public/tu-thong-dung.csv', 'utf8'));
    expect(rows.length).toBeGreaterThanOrEqual(500);
    expect(rows.length).toBeLessThanOrEqual(MAX_ROWS);
    expect(rows.every((r) => r.word && r.meanings.length && r.example && r.tags === 'thông dụng')).toBe(true);
    expect(new Set(rows.map((r) => r.word)).size).toBe(rows.length);
  });
  test('thêm vào bộ riêng; bấm lại không tạo trùng', async () => {
    const rows = parseStarter(FILE);
    expect((await addBundle(ctx.store, rows, 'Từ thông dụng')).created).toBe(1);
    expect((await addBundle(ctx.store, rows, 'Từ thông dụng')).skipped).toBe(1);
    expect((await ctx.store.listDecks()).map((d) => d.name)).toEqual(['Chung', 'Từ thông dụng']);
  });
  test('thẻ mới tự lưu được học trước thẻ của bộ có sẵn', async () => {
    await addBundle(ctx.store, parseStarter(FILE), 'Từ thông dụng');
    const own = await ctx.store.createCard({ deckId: 'deck-chung', word: 'mine', meanings: ['a'], ipa: '', example: '' });
    expect((await todayPlan(ctx.db, Date.now())).queue[0]).toBe(own.id);
  });
  test('trang Nhập có nút thêm bộ vào kho', async () => {
    renderAt(<ImportPage store={ctx.store} loadStarter={async () => FILE} />, ctx.services);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm bộ từ thông dụng' }));
    expect(await screen.findByText(/Đã thêm 1 từ, bỏ qua 0 từ đã có/)).toBeInTheDocument();
    await waitFor(async () => expect(await ctx.db.cards.count()).toBe(1));
  });
});
