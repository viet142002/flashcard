import type { Card } from '../types';
import { primaryMeaning } from './answer';

// 'word': the English word falls, copy it. 'meaning': the Vietnamese meaning falls, type the English word.
export type GameMode = 'word' | 'meaning';
export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: [Level, string][] = [['easy', 'Dễ'], ['medium', 'Trung bình'], ['hard', 'Khó']];
// Fall speed is in screen heights per second and grows with time up to base+extra; the gap is seconds between new words.
const PACE: Record<Level, { base: number; ramp: number; extra: number; gap: number; minGap: number }> = {
  easy: { base: 0.03, ramp: 0.0004, extra: 0.04, gap: 3.5, minGap: 2 },
  medium: { base: 0.04, ramp: 0.0006, extra: 0.06, gap: 3, minGap: 1.5 },
  hard: { base: 0.055, ramp: 0.0008, extra: 0.09, gap: 2.5, minGap: 1.2 },
};

export interface Falling { id: number; card: Card; text: string; label: string; x: number; y: number }
export interface Game {
  mode: GameMode; level: Level; falling: Falling[]; buffer: string;
  lives: number; score: number; combo: number; best: number;
  killed: Card[]; missed: Card[]; kills: number; misses: number;
  nextId: number; spawnIn: number; elapsed: number; over: boolean;
}

export const LIVES = 3;
export const MAX_LEN = 16;
const MAX_LABEL = 28;

export const newGame = (mode: GameMode = 'word', level: Level = 'medium'): Game => ({ mode, level, falling: [], buffer: '', lives: LIVES, score: 0, combo: 0, best: 0, killed: [], missed: [], kills: 0, misses: 0, nextId: 1, spawnIn: 0.5, elapsed: 0, over: false });

const textOf = (c: Card) => c.word.normalize('NFC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const labelOf = (c: Card, mode: GameMode) => (mode === 'meaning' ? primaryMeaning(c).slice(0, MAX_LABEL) : textOf(c));

// Cards that fit on screen; in meaning mode they also need a meaning to show.
export const playable = (cards: Card[], mode: GameMode = 'word'): Card[] =>
  cards.filter((c) => c.deleted_at === null && textOf(c).length > 0 && textOf(c).length <= MAX_LEN && labelOf(c, mode) !== '');

const fallSpeed = (g: Game) => { const p = PACE[g.level]; return p.base + Math.min(p.extra, g.elapsed * p.ramp); };
const spawnGap = (g: Game) => { const p = PACE[g.level]; return Math.max(p.minGap, p.gap - g.elapsed * 0.02); };

// The word the player is heading for: the lowest one that still matches what was typed.
export const target = (g: Game): Falling | undefined =>
  g.buffer ? g.falling.filter((f) => f.text.startsWith(g.buffer)).sort((a, b) => b.y - a.y)[0] : undefined;

// Moves the game on by dt seconds; mutates g. Cards on screen are not picked twice.
export function tick(g: Game, dt: number, cards: Card[], random: () => number = Math.random): void {
  if (g.over) return;
  g.elapsed += dt;
  g.spawnIn -= dt;
  if (g.spawnIn <= 0) {
    const free = cards.filter((c) => !g.falling.some((f) => f.card.id === c.id));
    const card = free[Math.floor(random() * free.length)];
    if (card) {
      const label = labelOf(card, g.mode);
      // Keep the whole label on screen: the longer it is, the less room it has to the right.
      const x = random() * Math.max(0.02, 0.92 - label.length * 0.024);
      g.falling.push({ id: g.nextId++, card, text: textOf(card), label, x, y: 0 });
    }
    g.spawnIn = spawnGap(g);
  }
  const speed = fallSpeed(g);
  for (const f of g.falling) f.y += speed * dt;
  for (const f of g.falling.filter((w) => w.y >= 1)) {
    g.falling.splice(g.falling.indexOf(f), 1);
    g.missed.push(f.card);
    g.combo = 0;
    if (--g.lives <= 0) g.over = true;
  }
  if (g.buffer && !g.falling.some((f) => f.text.startsWith(g.buffer))) g.buffer = '';
}

// One key press. Returns the card that was just finished, if any.
export function press(g: Game, key: string): Card | null {
  if (g.over || key.length !== 1) return null;
  const next = g.buffer + key.toLowerCase();
  if (!g.falling.some((f) => f.text.startsWith(next))) { g.combo = 0; g.misses++; return null; }
  g.buffer = next;
  const done = g.falling.filter((f) => f.text === next).sort((a, b) => b.y - a.y)[0];
  if (!done) return null;
  g.falling.splice(g.falling.indexOf(done), 1);
  g.buffer = '';
  g.combo++; g.best = Math.max(g.best, g.combo); g.kills++;
  g.score += Math.floor(done.text.length * (1 + Math.min(g.combo - 1, 9) * 0.1));
  g.killed.unshift(done.card);
  return done.card;
}
