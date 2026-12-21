import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { TypeGame } from '../src/pages/Game';
import type { Card } from '../src/types';
import { makeServices, renderAt } from './helpers';

const cat: Card = { id: 'c1', deck_id: 'd', word: 'cat', lemma: 'cat', meaning_vi: '["con mèo"]', ipa: '/kæt/', example: 'A cat sat.', source_sentence: '', source_url: '', tags: '', meaning_source: 'ai', updated_at: 1, deleted_at: null, seq: 1 };

describe('TypeGame', () => {
  test('empty state without cards', async () => {
    const { services, db } = makeServices();
    renderAt(<TypeGame db={db} speak={vi.fn()} />, services);
    expect(await screen.findByText('Chưa có thẻ nào để chơi.')).toBeInTheDocument();
  });

  test('typing a falling word shows its meaning, ipa and example in the sidebar', async () => {
    const { services, db } = makeServices();
    await db.cards.put(cat);
    renderAt(<TypeGame db={db} speak={vi.fn()} />, services);
    fireEvent.click(await screen.findByRole('button', { name: 'Gõ từ hiện sẵn' }));
    await screen.findByText('cat', { selector: '.game-fall', exact: false }, { timeout: 3000 });
    const box = screen.getByLabelText('Gõ từ vào đây');
    for (const ch of 'cat') fireEvent.change(box, { target: { value: ch } });
    await waitFor(() => expect(screen.getByText('con mèo')).toBeInTheDocument());
    expect(screen.getByText('/kæt/')).toBeInTheDocument();
    expect(screen.getByText('A cat sat.')).toBeInTheDocument();
  });
});
