import { describe, expect, it } from 'vitest';
import { LEVELS, LIVES, newGame, playable, press, target, tick } from '../src/lib/typegame';
import type { Card } from '../src/types';

const card = (id: string, word: string, deleted: number | null = null, vi = '["nghĩa"]') => ({ id, word, deleted_at: deleted, meaning_vi: vi } as Card);
const typeAll = (g: ReturnType<typeof newGame>, s: string) => [...s].map((ch) => press(g, ch)).find(Boolean) ?? null;

describe('typegame', () => {
  it('skips deleted and unplayable cards', () => {
    expect(playable([card('1', 'cat'), card('2', 'dog', 5), card('3', ' '), card('4', 'x'.repeat(17))]).map((c) => c.id)).toEqual(['1']);
  });
  it('meaning mode needs a meaning to show', () => {
    expect(playable([card('1', 'cat'), card('2', 'dog', null, '[]')], 'meaning').map((c) => c.id)).toEqual(['1']);
  });
  it('spawns and kills when the word is typed (case-insensitive)', () => {
    const g = newGame(); tick(g, 0.6, [card('1', 'Cat')], () => 0);
    expect(g.falling).toHaveLength(1);
    expect(press(g, 'c')).toBeNull();
    expect(target(g)?.card.id).toBe('1');
    expect(typeAll(g, 'AT')?.id).toBe('1');
    expect(g.falling).toHaveLength(0);
    expect(g.score).toBeGreaterThan(0);
    expect(g.kills).toBe(1);
  });
  it('a wrong key breaks the combo and counts a miss but keeps what was typed', () => {
    const g = newGame(); tick(g, 0.6, [card('1', 'cat')], () => 0);
    press(g, 'c'); press(g, 'a'); press(g, 'z');
    expect(g.combo).toBe(0); expect(g.misses).toBe(1); expect(g.buffer).toBe('ca');
    expect(press(g, 't')?.id).toBe('1');
  });
  it('meaning mode shows the meaning but is typed in English', () => {
    const g = newGame('meaning'); tick(g, 0.6, [card('1', 'cat', null, '["con mèo"]')], () => 0);
    expect(g.falling[0]!.label).toBe('con mèo');
    expect(typeAll(g, 'cat')?.id).toBe('1');
  });
  it('a word reaching the bottom costs a life, is remembered as missed, and out of lives ends the game', () => {
    const g = newGame(); const cards = [card('1', 'cat')];
    for (let i = 0; i < 2000 && !g.over; i++) tick(g, 0.1, cards, () => 0);
    expect(g.over).toBe(true); expect(g.lives).toBe(0); expect(LIVES).toBe(3);
    expect(g.missed.map((c) => c.id)).toEqual(['1', '1', '1']);
  });
  it('long labels start far enough left to stay on screen', () => {
    const g = newGame('meaning'); tick(g, 0.6, [card('1', 'cat', null, `["${'a'.repeat(40)}"]`)], () => 0.999);
    expect(g.falling[0]!.x + g.falling[0]!.label.length * 0.024).toBeLessThanOrEqual(0.95);
  });
  it('harder levels fall faster, and every level speeds up with time', () => {
    const drop = (level: 'easy' | 'medium' | 'hard', warm: number) => {
      const g = newGame('word', level); g.elapsed = warm; g.spawnIn = 99; g.falling.push({ id: 1, card: card('1', 'cat'), text: 'cat', label: 'cat', x: 0, y: 0 });
      tick(g, 1, []); return g.falling[0]!.y;
    };
    expect(LEVELS.map(([l]) => l)).toEqual(['easy', 'medium', 'hard']);
    expect(drop('easy', 0)).toBeLessThan(drop('medium', 0));
    expect(drop('medium', 0)).toBeLessThan(drop('hard', 0));
    for (const [l] of LEVELS) expect(drop(l, 0)).toBeLessThan(drop(l, 60));
    expect(drop('medium', 0)).toBeLessThan(0.07); // slower than before the setting existed
  });
  it('does nothing after game over', () => {
    const g = newGame(); g.over = true;
    expect(press(g, 'a')).toBeNull();
  });
});
