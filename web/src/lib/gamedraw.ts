// Draws the typing-game scene behind the words. The words themselves stay in the DOM so they are sharp.
import { ENEMY_ABOVE, enemyKind, groundOf, scaleOf, shipAt, toPixels, type Scene, type Size } from './gamescene';
import type { Falling, GameMode } from './typegame';

export interface View { falling: Falling[]; mode: GameMode; lives: number }

const SHAPES = {
  ship: 'M0 -26 L7 -8 L24 12 L9 8 L5 16 L-5 16 L-9 8 L-24 12 L-7 -8 Z',
  cockpit: 'M0 -14 L4 -3 L0 3 L-4 -3 Z',
  drone: 'M-8 -6 L8 -6 L12 2 L5 10 L-5 10 L-12 2 Z M-12 0 L-24 -6 L-20 8 Z M12 0 L24 -6 L20 8 Z',
  rock: 'M-20 -4 L-12 -17 L4 -20 L18 -10 L21 5 L10 18 L-7 19 L-19 10 Z',
  craters: 'M-6 -6 a4 4 0 1 0 .1 0 Z M7 5 a3 3 0 1 0 .1 0 Z',
  cruiser: 'M-38 -4 L-22 -13 L22 -13 L38 -4 L26 8 L12 6 L6 15 L-6 15 L-12 6 L-26 8 Z',
  windows: 'M-16 -6 h6 v4 h-6 Z M-3 -6 h6 v4 h-6 Z M10 -6 h6 v4 h-6 Z',
};
let paths: Record<keyof typeof SHAPES, Path2D> | null = null; // built on first use: not every DOM has Path2D

const STARS = 40;
// A fixed pseudo-random 0..1 per star: a plain multiple of a constant lines the stars up.
const scatter = (i: number, seed: number) => { const n = Math.sin((i + 1) * seed) * 43758.5453; return n - Math.floor(n); };

export function drawScene(canvas: HTMLCanvasElement, scene: Scene, view: View): void {
  const ctx = canvas.getContext('2d');
  const size: Size = { w: canvas.clientWidth, h: canvas.clientHeight };
  if (!ctx || !size.w || !size.h) return;
  paths ??= Object.fromEntries(Object.entries(SHAPES).map(([k, d]) => [k, new Path2D(d)])) as Record<keyof typeof SHAPES, Path2D>;
  const p = paths;
  const k = scaleOf(size);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(size.w * dpr);
  const height = Math.round(size.h * dpr);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }

  const css = getComputedStyle(canvas);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const beam = (tier: number) => color(`--game-beam-${tier}`);
  const rock = color('--game-rock');

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size.w, size.h);
  if (scene.shake > 0) {
    const amount = 6 * (scene.shake / 0.25);
    ctx.translate((Math.random() - 0.5) * 2 * amount, (Math.random() - 0.5) * 2 * amount);
  }

  ctx.fillStyle = color('--game-star');
  for (let i = 0; i < STARS; i++) {
    const y = (scatter(i, 78.233) * size.h + scene.time * (4 + (i % 3) * 3)) % size.h;
    ctx.fillRect(scatter(i, 12.9898) * size.w, y, 2, 2);
  }

  for (const f of view.falling) {
    const at = toPixels(f, size);
    const kind = enemyKind(f.text, view.mode);
    ctx.save();
    ctx.translate(at.x, at.y - ENEMY_ABOVE * k);
    ctx.scale(k, k);
    if (kind === 'rock') ctx.rotate(scene.time * 0.4 * (f.id % 2 ? 1 : -1) + f.id);
    ctx.fillStyle = scene.glow.has(f.id) ? beam(scene.tier) : rock;
    ctx.fill(p[kind]);
    if (kind !== 'drone') {
      ctx.fillStyle = color('--game-sky-1');
      ctx.globalAlpha = 0.6;
      ctx.fill(p[kind === 'rock' ? 'craters' : 'windows']);
    }
    ctx.restore();
  }

  ctx.lineCap = 'round';
  for (const b of scene.beams) {
    ctx.globalAlpha = Math.min(1, b.ttl / (b.big ? 0.2 : 0.12));
    ctx.strokeStyle = beam(b.tier);
    ctx.lineWidth = b.big ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(b.from.x, b.from.y);
    ctx.lineTo(b.to.x, b.to.y);
    ctx.stroke();
  }

  const ground = size.h - groundOf(size); // the apex of the shield is where y = 1
  if (view.lives > 0) {
    ctx.globalAlpha = view.lives >= 3 ? 0.9 : view.lives === 2 ? 0.55 : 0.25;
    ctx.strokeStyle = beam(0);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, ground + 18);
    ctx.quadraticCurveTo(size.w / 2, ground - 18, size.w, ground + 18);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color('--danger');
    ctx.lineWidth = 2;
    const cracks = view.lives >= 3 ? 0 : view.lives === 2 ? 2 : 4;
    for (let i = 0; i < cracks; i++) {
      const t = [0.3, 0.7, 0.15, 0.85][i]!;
      const x = t * size.w;
      const y = ground + 18 - 72 * t * (1 - t); // the point of the curve at t
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 9);
      ctx.lineTo(x + 3, y - 2);
      ctx.lineTo(x - 3, y + 3);
      ctx.lineTo(x + 4, y + 10);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  if (!scene.shipGone) {
    const ship = shipAt(size);
    ctx.save();
    ctx.translate(ship.x, ship.y + (scene.recoil > 0 ? (3 * scene.recoil) / 0.15 : 0));
    ctx.scale(k, k);
    ctx.rotate(scene.angle);
    const flame = 10 + 6 * Math.abs(Math.sin(scene.time * 20));
    ctx.fillStyle = beam(scene.tier);
    ctx.beginPath();
    ctx.moveTo(-5, 16);
    ctx.lineTo(0, 16 + flame);
    ctx.lineTo(5, 16);
    ctx.fill();
    ctx.fillStyle = color('--game-ship');
    ctx.fill(p.ship);
    ctx.fillStyle = beam(scene.tier);
    ctx.fill(p.cockpit);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${18 * k}px system-ui, sans-serif`;
  for (const q of scene.particles) {
    ctx.globalAlpha = Math.max(0, q.ttl / q.life);
    ctx.fillStyle = q.color === 'beam' ? beam(scene.tier) : q.color === 'rock' ? rock : color('--danger');
    if (q.char) ctx.fillText(q.char, q.x, q.y);
    else ctx.fillRect(q.x - 1.5 * k, q.y - 1.5 * k, 3 * k, 3 * k);
  }

  ctx.font = `600 ${15 * k}px system-ui, sans-serif`;
  for (const f of scene.floats) {
    const half = ctx.measureText(f.text).width / 2 + 6;
    const x = Math.min(Math.max(f.x, half), size.w - half);
    ctx.globalAlpha = Math.min(1, f.ttl / 0.3);
    if (f.kind === 'missed') {
      ctx.fillStyle = color('--surface');
      ctx.fillRect(x - half, f.y - 11 * k, half * 2, 22 * k);
    }
    ctx.fillStyle = f.kind === 'missed' ? color('--fg') : beam(scene.tier);
    ctx.fillText(f.text, x, f.y);
  }
  ctx.globalAlpha = 1;
}
