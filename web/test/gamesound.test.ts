import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createSound, soundsFor } from '../src/lib/gamesound';
import type { GameEvent } from '../src/lib/typegame';
import type { Card } from '../src/types';

const c = { id: '1', word: 'cat' } as Card;
const kill = (combo: number): GameEvent => ({ type: 'kill', id: 1, card: c, x: 0, y: 0, points: 3, combo });

beforeEach(() => localStorage.clear());

describe('gamesound', () => {
  test('maps events to sounds', () => {
    expect([1, 5, 6, 10].map((n) => soundsFor(kill(n)))).toEqual([['kill'], ['kill', 'combo5'], ['kill'], ['kill', 'combo10']]);
    expect(soundsFor({ type: 'crash', card: c, x: 0, last: false })).toEqual(['crash']);
    expect(soundsFor({ type: 'crash', card: c, x: 0, last: true })).toEqual(['crash', 'over']);
    expect(soundsFor({ type: 'typo' })).toEqual(['typo']);
  });
  test('is on by default, remembers off, and never opens audio while off', () => {
    const make = vi.fn(); const s = createSound(make);
    expect(s.on()).toBe(true); s.setOn(false); s.play('hit');
    expect(make).not.toHaveBeenCalled(); expect(createSound(make).on()).toBe(false);
  });
  test('a browser without audio stays silent, without errors', () => {
    const make = vi.fn(() => { throw new Error('no audio'); }); const s = createSound(make);
    expect(() => { s.play('hit'); s.play('kill'); }).not.toThrow(); expect(make).toHaveBeenCalledTimes(1);
  });
});
