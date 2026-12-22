// What the typing game shows on top of its rules: beams, sparks, floating texts, shake. No drawing here.
import { labelOf, type GameEvent, type GameMode } from './typegame';

export const GROUND = 96; // px under the shield, for the ship and the typed letters
export const ENEMY_ABOVE = 56; // px from the bottom of a word to the centre of the enemy carrying it
export const MAX_PARTICLES = 200;

export interface Size { w: number; h: number }
export interface Point { x: number; y: number }
export type EnemyKind = 'drone' | 'rock' | 'cruiser';
export type Tier = 0 | 1 | 2;
export interface Beam { from: Point; to: Point; ttl: number; big: boolean; tier: Tier }
export interface Particle { x: number; y: number; vx: number; vy: number; ttl: number; life: number; color: 'beam' | 'rock' | 'danger'; char?: string } // char: a letter of the shot word
export interface FloatText { x: number; y: number; text: string; ttl: number; life: number; kind: 'points' | 'missed' }
export interface Scene {
  calm: boolean; time: number; angle: number; recoil: number; shake: number; tier: Tier; shipGone: boolean;
  glow: Map<number, number>; // word id -> seconds it still lights up
  beams: Beam[]; particles: Particle[]; floats: FloatText[];
}

export const newScene = (calm: boolean): Scene => ({ calm, time: 0, angle: 0, recoil: 0, shake: 0, tier: 0, shipGone: false, glow: new Map(), beams: [], particles: [], floats: [] });

// A wide field (desktop) draws everything bigger. styles.css uses the same width for the words.
export const scaleOf = (size: Size) => (size.w >= 700 ? 1.4 : 1);
export const groundOf = (size: Size) => GROUND * scaleOf(size);
// y = 1 is the shield, not the bottom edge.
export const toPixels = (p: Point, size: Size): Point => ({ x: p.x * size.w, y: p.y * (size.h - groundOf(size)) });
export const shipAt = (size: Size): Point => ({ x: size.w / 2, y: size.h - groundOf(size) + 30 * scaleOf(size) });
// In meaning mode the shape must not hint at how long the answer is.
export const enemyKind = (text: string, mode: GameMode): EnemyKind =>
  mode === 'meaning' ? 'rock' : text.length <= 5 ? 'drone' : text.length <= 9 ? 'rock' : 'cruiser';
export const tierOf = (combo: number): Tier => (combo >= 10 ? 2 : combo >= 5 ? 1 : 0);

function burst(s: Scene, at: Point, count: number, color: Particle['color'], random: () => number) {
  if (s.calm) return;
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const speed = 60 + random() * 160;
    const life = 0.4 + random() * 0.4;
    s.particles.push({ x: at.x, y: at.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, ttl: life, life, color });
  }
  if (s.particles.length > MAX_PARTICLES) s.particles.splice(0, s.particles.length - MAX_PARTICLES);
}

// The shot word comes apart into its own letters, spread along where it was.
function shatter(s: Scene, at: Point, word: string, scale: number, random: () => number) {
  if (s.calm) return;
  const letters = [...word.toLowerCase()];
  letters.forEach((char, i) => {
    if (char === ' ') return;
    const side = i - (letters.length - 1) / 2;
    const life = 0.7 + random() * 0.4;
    s.particles.push({ x: at.x + side * 9 * scale, y: at.y, vx: side * 22 + (random() - 0.5) * 60, vy: -60 - random() * 110, ttl: life, life, color: 'beam', char });
  });
  if (s.particles.length > MAX_PARTICLES) s.particles.splice(0, s.particles.length - MAX_PARTICLES);
}

const float = (s: Scene, at: Point, text: string, life: number, kind: FloatText['kind']) =>
  s.floats.push({ x: at.x, y: at.y, text, ttl: life, life, kind });

export function applyEvent(s: Scene, e: GameEvent, size: Size, random: () => number = Math.random): void {
  const enemy = (x: number, y: number) => { const p = toPixels({ x, y }, size); return { x: p.x, y: p.y - ENEMY_ABOVE * scaleOf(size) }; };
  const shoot = (to: Point, big: boolean) => s.beams.push({ from: shipAt(size), to, ttl: big ? 0.2 : 0.12, big, tier: s.tier });
  if (e.type === 'typo') {
    s.tier = 0;
    if (!s.calm) s.recoil = 0.15;
  } else if (e.type === 'hit') {
    s.tier = tierOf(e.combo);
    shoot(enemy(e.x, e.y), false);
    s.glow.set(e.id, 0.12);
    if (!s.calm) s.recoil = 0.08;
  } else if (e.type === 'kill') {
    const at = enemy(e.x, e.y);
    s.tier = tierOf(e.combo);
    shoot(at, true);
    burst(s, at, 12, 'rock', random);
    shatter(s, at, e.card.word, scaleOf(size), random);
    float(s, at, `+${e.points}`, 0.8, 'points');
  } else {
    const at = { x: e.x * size.w, y: size.h - groundOf(size) };
    const meaning = labelOf(e.card, 'meaning');
    s.tier = 0;
    if (!s.calm) s.shake = 0.25;
    burst(s, at, 12, 'danger', random);
    float(s, { x: at.x, y: at.y - 18 }, meaning ? `${e.card.word} = ${meaning}` : e.card.word, 2, 'missed');
    if (e.last) {
      burst(s, shipAt(size), 60, 'danger', random);
      s.shipGone = true;
    }
  }
}

const left = <T extends { ttl: number }>(items: T[], dt: number) => items.filter((i) => (i.ttl -= dt) > 0);

// aim: the target relative to the ship, in pixels.
export function stepScene(s: Scene, dt: number, aim: Point | null): void {
  if (!s.calm) s.time += dt;
  const wanted = aim ? Math.atan2(aim.x, -aim.y) : 0;
  s.angle += (wanted - s.angle) * (1 - Math.exp(-12 * dt));
  s.recoil = Math.max(0, s.recoil - dt);
  s.shake = Math.max(0, s.shake - dt);
  for (const [id, ttl] of s.glow) if (ttl <= dt) s.glow.delete(id); else s.glow.set(id, ttl - dt);
  s.beams = left(s.beams, dt);
  s.particles = left(s.particles, dt);
  s.floats = left(s.floats, dt);
  for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; }
  for (const f of s.floats) if (f.kind === 'points') f.y -= 20 * dt;
}
