import { beforeEach, describe, expect, test, vi } from 'vitest';
import { clearLocal } from '../src/lib/account';
import { readBest, saveBest } from '../src/lib/gamebest';
import { makeServices } from './helpers';

beforeEach(() => localStorage.clear());

describe('gamebest', () => {
  test('keeps one record per mode and level', () => {
    expect(saveBest('word', 'easy', 10)).toBe(true);
    expect(saveBest('word', 'easy', 10)).toBe(false);
    expect(saveBest('word', 'easy', 9)).toBe(false);
    expect([readBest('word', 'easy'), readBest('word', 'hard'), readBest('meaning', 'easy')]).toEqual([10, 0, 0]);
  });
  test('zero is never a record', () => { expect(saveBest('word', 'easy', 0)).toBe(false); });
  test.each(['abc', '-5', 'Infinity'])('a broken value %s counts as 0', (v) => {
    localStorage.setItem('game.best.word.easy', v); expect(readBest('word', 'easy')).toBe(0);
  });
  test('clearLocal removes records but keeps the chosen level', async () => {
    saveBest('word', 'easy', 10); localStorage.setItem('game.level', 'hard');
    await clearLocal(makeServices().db);
    expect(readBest('word', 'easy')).toBe(0); expect(localStorage.getItem('game.level')).toBe('hard');
  });
  test('a full or blocked storage does not throw, and is not reported as a record', () => {
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(saveBest('word', 'easy', 10)).toBe(false);
    write.mockRestore();
  });
});
