import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Review } from '../src/pages/Review';
import type { Mode } from '../src/types';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const speak = vi.fn();
const add = async (id: string, reps = 0) => {
  await ctx.db.cards.put({ id, deck_id: 'deck-chung', word: id, lemma: id, meaning_vi: `["nghĩa ${id}"]`, ipa: '', example: '', source_sentence: `The ${id} is here.`, source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: id, state: reps ? 2 : 0, due_at: 1, last_review_at: reps ? 1 : null, stability: 3, difficulty: 5, reps, lapses: 0, updated_at: 1, seq: 1 });
};
const show = (mode: Mode = 'flip') => renderAt(<Review mode={mode} db={ctx.db} store={ctx.store} speak={speak} now={() => clock.now} />, ctx.services);

beforeEach(async () => { speak.mockClear(); clock.now = Date.now(); ctx = makeServices(); await seedDeck(ctx.db); });

describe('bố cục phiên ôn (A3)', () => {
  test('nhãn đầu màn cho biết thẻ mới hay ôn lại và bộ nào', async () => {
    await add('bank', 2);
    show();
    await screen.findByRole('heading', { name: 'bank' });
    expect(screen.getByText('Ôn lại')).toBeInTheDocument();
    expect(screen.getByText('Chung')).toBeInTheDocument();
    expect(screen.getByText('Chạm thẻ để xem nghĩa')).toBeInTheDocument();
  });
  test('nghe chậm đọc cùng từ với tốc độ thấp', async () => {
    await add('bank');
    show();
    await screen.findByRole('heading', { name: 'bank' });
    expect(screen.getByText('Thẻ mới')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nghe chậm' }));
    expect(speak).toHaveBeenLastCalledWith('bank', 0.6);
  });
  test('gõ từ: Kiểm tra là nút chính, Không biết là nút chữ', async () => {
    await add('bank');
    show('type');
    expect(await screen.findByRole('button', { name: 'Kiểm tra' })).toHaveClass('primary');
    expect(screen.getByRole('button', { name: 'Không biết' })).toHaveClass('text-button');
  });
});
