import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TypeGame } from '../src/pages/Game';
import type { Card } from '../src/types';
import { readBest } from '../src/lib/gamebest';
import { createSound } from '../src/lib/gamesound';
import { makeServices, manualFrames, renderAt } from './helpers';

const cat: Card = { id: 'c1', deck_id: 'd', word: 'cat', lemma: 'cat', meaning_vi: '["con mèo"]', ipa: '/kæt/', example: 'A cat sat.', source_sentence: '', source_url: '', tags: '', meaning_source: 'ai', updated_at: 1, deleted_at: null, seq: 1 };

// Starts a round with one card, 'cat', and drives it frame by frame.
async function startRound() {
  const frames = manualFrames();
  const { services, db } = makeServices(); await db.cards.put(cat);
  const { container } = renderAt(<TypeGame db={db} speak={vi.fn()} />, services);
  fireEvent.click(await screen.findByRole('button', { name: 'Gõ từ hiện sẵn' }));
  const until = (done: () => unknown) => { for (let i = 0; i < 2000 && !done(); i++) frames(1); expect(done()).toBeTruthy(); };
  const shoot = () => {
    until(() => container.querySelector('.game-fall'));
    for (const ch of 'cat') fireEvent.change(screen.getByLabelText('Gõ từ vào đây'), { target: { value: ch } });
  };
  return { container, frames, until, shoot };
}
const results = () => screen.queryByText(/^Hết mạng\. \d/);

describe('TypeGame', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  test('the start panel shows the records of the chosen speed', async () => {
    localStorage.setItem('game.best.word.medium', '42');
    localStorage.setItem('game.best.meaning.hard', '7');
    const { services, db } = makeServices(); await db.cards.put(cat);
    renderAt(<TypeGame db={db} speak={vi.fn()} />, services);
    expect(await screen.findByText('Kỷ lục mức Trung bình: từ hiện sẵn 42, theo nghĩa 0')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Khó' }));
    expect(screen.getByText('Kỷ lục mức Khó: từ hiện sẵn 0, theo nghĩa 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Dễ' }));
    expect(screen.queryByText(/^Kỷ lục mức/)).toBeNull();
  });
  test('a finished round saves the record; a practice round does not', async () => {
    const { until, shoot } = await startRound();
    shoot(); until(results);
    expect(screen.getByText('Kỷ lục mới!')).toBeInTheDocument();
    expect(readBest('word', 'medium')).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Luyện lại các từ này' }));
    shoot(); shoot(); until(results);
    expect(screen.queryByText('Kỷ lục mới!')).toBeNull();
    expect(readBest('word', 'medium')).toBe(3);
  }, 20_000);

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

  test('the results wait for the ship to explode, and Escape cannot revive the round', async () => {
    const { container, frames, until } = await startRound();
    until(() => screen.queryByLabelText('Còn 0 mạng'));
    const box = screen.getByLabelText('Gõ từ vào đây');
    fireEvent.keyDown(box, { key: 'Escape' });
    frames(5);
    expect(container.querySelector('.game-overlay')).toBeNull();
    frames(6);
    expect(results()).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByText('Đã tạm dừng.')).toBeNull();
  }, 20_000);
  test('a dropped word is announced', async () => {
    const { until } = await startRound();
    until(() => screen.queryByText('Rơi mất cat'));
  }, 20_000);
  test('the sound button toggles without pausing the round', async () => {
    const sound = createSound(() => { throw new Error('no audio'); });
    const { services, db } = makeServices(); await db.cards.put(cat);
    renderAt(<TypeGame db={db} speak={vi.fn()} sound={sound} />, services);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Gõ từ hiện sẵn' }));
    const box = screen.getByLabelText('Gõ từ vào đây');
    await waitFor(() => expect(box).toHaveFocus());
    const button = screen.getByRole('button', { name: 'Âm thanh' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(box).toHaveFocus(); expect(screen.queryByText('Đã tạm dừng.')).toBeNull();
    expect(sound.on()).toBe(false);
  });
  test('the sound button works from the keyboard without pausing; leaving the score bar does pause', async () => {
    const sound = createSound(() => { throw new Error('no audio'); });
    const { services, db } = makeServices(); await db.cards.put(cat);
    renderAt(<TypeGame db={db} speak={vi.fn()} sound={sound} />, services);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Gõ từ hiện sẵn' }));
    const box = screen.getByLabelText('Gõ từ vào đây');
    await waitFor(() => expect(box).toHaveFocus());
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Âm thanh' })).toHaveFocus();
    await user.keyboard(' ');
    expect(sound.on()).toBe(false);
    expect(box).toHaveFocus(); expect(screen.queryByText('Đã tạm dừng.')).toBeNull();
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(screen.getByText('Đã tạm dừng.')).toBeInTheDocument();
  });
});
