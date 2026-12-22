// The best typing-game score per mode and speed, kept on this device only.
import type { GameMode, Level } from './typegame';

const PREFIX = 'game.best.';
const key = (mode: GameMode, level: Level) => `${PREFIX}${mode}.${level}`;

export function readBest(mode: GameMode, level: Level): number {
  const n = Number(localStorage.getItem(key(mode, level)));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function saveBest(mode: GameMode, level: Level, score: number): boolean {
  if (score <= readBest(mode, level)) return false;
  try {
    localStorage.setItem(key(mode, level), String(score));
  } catch {
    return false; // full or blocked storage must not stop the end of the round
  }
  return true;
}

export function clearBests(): void {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
  for (const k of keys) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
}
