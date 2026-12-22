import { describe, expect, it } from 'vitest';
import { applyEvent, enemyKind, groundOf, MAX_PARTICLES, newScene, scaleOf, stepScene, tierOf, toPixels } from '../src/lib/gamescene';
import type { GameEvent } from '../src/lib/typegame';
import type { Card } from '../src/types';

const size = { w: 600, h: 496 };
const card = (word: string, vi = '["con mèo"]') => ({ id: word, word, meaning_vi: vi } as Card);
const kill: GameEvent = { type: 'kill', id: 1, card: card('cat'), x: 0.5, y: 0.5, points: 12, combo: 5 };
const crash = (c: Card, last = false): GameEvent => ({ type: 'crash', card: c, x: 0.2, last });

describe('gamescene', () => {
  it('maps y = 1 to the shield, not the bottom edge', () => { expect(toPixels({ x: 0.5, y: 1 }, size)).toEqual({ x: 300, y: 400 }); });
  it('picks the enemy from the word length, but never hints at it in meaning mode', () => {
    expect(['apple', 'banana', 'chocolate', 'vocabulary'].map((w) => enemyKind(w, 'word'))).toEqual(['drone', 'rock', 'rock', 'cruiser']);
    expect(enemyKind('vocabulary', 'meaning')).toBe('rock');
  });
  it('combo tiers start at 5 and 10', () => { expect([4, 5, 9, 10].map(tierOf)).toEqual([0, 1, 1, 2]); });
  it('a hit fires one small beam and lights the enemy', () => {
    const s = newScene(false); applyEvent(s, { type: 'hit', id: 7, x: 0.5, y: 0.5, combo: 0 }, size);
    expect(s.beams).toMatchObject([{ big: false, tier: 0 }]); expect(s.glow.has(7)).toBe(true); expect(s.particles).toHaveLength(0);
  });
  it('a kill fires a big beam, explodes and floats the points', () => {
    const s = newScene(false); applyEvent(s, kill, size);
    expect(s.beams).toMatchObject([{ big: true, tier: 1 }]); expect(s.tier).toBe(1);
    expect(s.particles).toHaveLength(15); expect(s.floats.map((f) => f.text)).toEqual(['+12']);
  });
  it('a shot word breaks into its own letters', () => {
    const s = newScene(false); applyEvent(s, kill, size);
    expect(s.particles.flatMap((p) => p.char ?? [])).toEqual(['c', 'a', 't']);
  });
  it('a wide field gets bigger sprites and more room for the ship', () => {
    expect([scaleOf({ w: 699, h: 500 }), scaleOf({ w: 700, h: 500 })]).toEqual([1, 1.4]);
    expect(groundOf({ w: 800, h: 700 })).toBeCloseTo(134.4);
    expect(toPixels({ x: 0, y: 1 }, { w: 800, h: 700 }).y).toBeCloseTo(565.6);
  });
  it('a crash shakes, resets the tier and shows the missed word with its meaning', () => {
    const s = newScene(false); applyEvent(s, kill, size); applyEvent(s, crash(card('dog', '["con chó"]')), size);
    expect(s.shake).toBeCloseTo(0.25); expect(s.tier).toBe(0); expect(s.shipGone).toBe(false);
    expect(s.floats.at(-1)).toMatchObject({ text: 'dog = con chó', ttl: 2, kind: 'missed' });
  });
  it('a missed card without a meaning shows only the word', () => {
    const s = newScene(false); applyEvent(s, crash(card('dog', '[]')), size); expect(s.floats[0]!.text).toBe('dog');
  });
  it('the last crash destroys the ship', () => {
    const s = newScene(false); applyEvent(s, crash(card('dog'), true), size); expect(s.shipGone).toBe(true);
  });
  it('never keeps more than the particle limit', () => {
    const s = newScene(false); for (let i = 0; i < 50; i++) applyEvent(s, kill, size);
    expect(s.particles).toHaveLength(MAX_PARTICLES);
  });
  it('everything expires', () => {
    const s = newScene(false); applyEvent(s, { type: 'hit', id: 7, x: 0, y: 0, combo: 0 }, size); applyEvent(s, kill, size); applyEvent(s, crash(card('dog')), size); applyEvent(s, { type: 'typo' }, size);
    for (let i = 0; i < 30; i++) stepScene(s, 0.1, null);
    expect([s.beams, s.particles, s.floats].map((a) => a.length)).toEqual([0, 0, 0]);
    expect([s.glow.size, s.shake, s.recoil]).toEqual([0, 0, 0]);
  });
  it('calm mode keeps beams and texts but drops particles, shake, recoil and the moving clock', () => {
    const s = newScene(true); applyEvent(s, kill, size); applyEvent(s, crash(card('dog'), true), size); applyEvent(s, { type: 'typo' }, size); stepScene(s, 0.01, null);
    expect([s.particles.length, s.shake, s.recoil, s.time]).toEqual([0, 0, 0, 0]);
    expect(s.beams).toHaveLength(1); expect(s.floats).toHaveLength(2);
  });
  it('the ship turns towards its target and back to straight up', () => {
    const s = newScene(false); for (let i = 0; i < 20; i++) stepScene(s, 0.05, { x: 100, y: -100 });
    expect(s.angle).toBeCloseTo(Math.PI / 4, 1);
    for (let i = 0; i < 20; i++) stepScene(s, 0.05, null);
    expect(s.angle).toBeCloseTo(0, 1);
  });
});
