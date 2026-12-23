import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { schedule } from '../src/lib/schedule';
import { Review } from '../src/pages/Review';
import { Settings } from '../src/pages/Settings';
import type { Card, ReviewState } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const speak = vi.fn();
const at = (day: number) => new Date(2026, 11, day, 12).getTime();
const state = (id: string): ReviewState => ({ card_id: id, state: 2, due_at: at(5), last_review_at: at(1), stability: 20, difficulty: 5, reps: 3, lapses: 0, updated_at: 1, seq: 1 });
async function card(id: string, over: Partial<Card> = {}) {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: `["nghĩa ${id}"]`, ipa: `/${id}/`, example: `Example ${id}.`,
    source_sentence: `The ${id} is here.`, source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over });
  await ctx.db.reviewStates.put(state(id));
}
const show = () => renderAt(<Routes><Route path="/review" element={<Review db={ctx.db} store={ctx.store} speak={speak} now={() => clock.now} />} /></Routes>, ctx.services, '/review');
const front = async () => { await screen.findByTestId('flashcard'); await act(async () => {}); return screen.getByTestId('flashcard'); };
const reverse = () => screen.findByRole('button', { name: 'Việt → Anh' });

beforeEach(async () => { clock.now = at(10); speak.mockClear(); ctx = makeServices(); await seedDeck(ctx.db); });

describe('lật thẻ Việt sang Anh (FR-30)', () => {
  test('mặt hỏi là nghĩa và câu đã che từ; không lộ từ, phiên âm, giọng đọc; lật ra mới thấy', async () => {
    await card('bank');
    show();
    await front();
    fireEvent.click(await reverse());
    await waitFor(() => expect(screen.getByRole('heading', { name: 'nghĩa bank' })).toBeInTheDocument());
    const box = screen.getByTestId('flashcard');
    expect(box).toHaveTextContent('The ___ is here.');
    expect(box).not.toHaveTextContent('bank is');
    expect(screen.queryByText('/bank/')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Nghe/ })).toBeNull();
    fireEvent.keyDown(window, { key: 'r' });
    expect(speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
    expect(screen.getByRole('heading', { name: 'bank' })).toBeInTheDocument();
    expect(screen.getByText('/bank/')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'r' });
    expect(speak).toHaveBeenCalledWith('bank');
    fireEvent.click(screen.getByRole('button', { name: 'Được' }));
    await waitFor(async () => expect((await ctx.db.reviewLogs.toArray()).map((l) => l.mode)).toEqual(['flip']));
  });
  test('lựa chọn được nhớ cho phiên sau; thẻ chưa có nghĩa thì giữ chiều Anh sang Việt', async () => {
    await ctx.db.meta.put({ key: 'reverse', value: true });
    await card('bank', { meaning_vi: '[]' });
    show();
    await front();
    expect((await reverse()).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: 'bank' })).toBeInTheDocument();
  });
});

describe('mức nhớ mục tiêu (FR-31)', () => {
  test('mức cao thì ôn lại sớm hơn; giá trị lạ dùng 90%', () => {
    const due = (r?: number) => schedule(state('a'), 3, at(10), r).due_at;
    expect(due(0.95)).toBeLessThan(due(0.9));
    expect(due(0.85)).toBeGreaterThan(due(0.9));
    expect(due(undefined)).toBe(due(0.9));
    expect(due(7)).toBe(due(0.9));
  });
  test('lịch được lưu theo mức đã chọn và nút chấm báo đúng khoảng cách đó', async () => {
    await card('bank');
    await ctx.db.meta.put({ key: 'retention', value: 0.95 });
    show();
    await front();
    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
    const days = Math.round((schedule(state('bank'), 3, clock.now, 0.95).due_at - clock.now) / 86_400_000);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Được' })).toHaveTextContent(`${days} ngày`));
    fireEvent.click(screen.getByRole('button', { name: 'Được' }));
    await waitFor(async () => expect((await ctx.db.reviewStates.get('bank'))!.due_at).toBe(schedule(state('bank'), 3, clock.now, 0.95).due_at));
  });
  test('chọn trong Cài đặt', async () => {
    renderAt(<Settings api={ctx.services.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={() => {}} />, ctx.services, '/settings');
    const pick = await screen.findByLabelText('Mức nhớ mục tiêu') as HTMLSelectElement;
    expect(pick.value).toBe('0.9');
    fireEvent.change(pick, { target: { value: '0.85' } });
    await waitFor(async () => expect((await ctx.db.meta.get('retention'))?.value).toBe(0.85));
    await waitFor(() => expect(pick.value).toBe('0.85'));
  });
});
