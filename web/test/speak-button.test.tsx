import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { expect, test, vi } from 'vitest';
import { CardDetail } from '../src/pages/CardDetail';
import { Review } from '../src/pages/Review';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

const seed = async () => {
  const ctx = makeServices();
  await seedDeck(ctx.db);
  await ctx.db.cards.put({ id: 'bank', deck_id: 'deck-chung', word: 'bank', lemma: 'bank', meaning_vi: '["bờ"]', ipa: '/bæŋk/', example: 'On the bank.', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
  await ctx.db.reviewStates.put({ card_id: 'bank', state: 0, due_at: 1, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 1, seq: 1 });
  return ctx;
};
const isIconOnly = (name: string) => {
  const b = screen.getByRole('button', { name });
  expect(b.querySelector('svg')).toBeTruthy();
  expect(b.textContent).toBe('');
  return b;
};

test('phiên ôn: nút nghe từ và nghe câu ví dụ là icon loa', async () => {
  const ctx = await seed();
  const speak = vi.fn();
  renderAt(<Routes><Route path="/review" element={<Review db={ctx.db} store={ctx.store} speak={speak} now={() => clock.now} />} /></Routes>, ctx.services, '/review');
  await screen.findByRole('heading', { name: 'bank' });
  fireEvent.click(isIconOnly('Nghe'));
  expect(speak).toHaveBeenLastCalledWith('bank');
  fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
  fireEvent.click(isIconOnly('Nghe câu ví dụ'));
  expect(speak).toHaveBeenLastCalledWith('On the bank.');
});

test('chi tiết thẻ: nút nghe là icon loa', async () => {
  const ctx = await seed();
  renderAt(<Routes><Route path="/cards/:id" element={<CardDetail store={ctx.store} speak={vi.fn()} openUrl={vi.fn()} />} /></Routes>, ctx.services, '/cards/bank');
  await screen.findByLabelText('Từ');
  isIconOnly('Nghe');
});
