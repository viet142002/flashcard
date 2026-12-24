// The About page (FR-33): the real Gõ chữ game plays itself until the visitor takes over.
import { session } from '../lib/session';
import type { Card } from '../types';
import { newGame, press, takeEvents, target, tick } from '../lib/typegame';
import { applyEvent, ENEMY_ABOVE, groundOf, newScene, scaleOf, shipAt, stepScene, toPixels } from '../lib/gamescene';
import { drawScene } from '../lib/gamedraw';

const WORDS: [string, string][] = [['resilient', 'kiên cường'], ['bank', 'bờ sông'], ['reluctant', 'miễn cưỡng'], ['harbour', 'bến cảng'], ['thrive', 'phát triển mạnh'], ['scarce', 'khan hiếm'], ['breakthrough', 'bước đột phá'], ['yield', 'mang lại'], ['drought', 'hạn hán'], ['vivid', 'sống động'], ['neighbourhood', 'khu phố'], ['glance', 'liếc nhìn']];
const cards = WORDS.map(([word, vi], i) => ({ id: String(i), word, lemma: word, meaning_vi: JSON.stringify([vi]), deleted_at: null }) as unknown as Card);

const root = document.querySelector<HTMLElement>('[data-game]')!;
const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>('canvas'), layer = $('.gm-words'), input = $<HTMLInputElement>('input'), play = $<HTMLButtonElement>('.gm-play'), hold = $<HTMLButtonElement>('.loop-pause');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let auto = true, held = false, seen = false, raf = 0, last = 0, keyIn = 1.2;
let game = newGame('word', 'medium'), scene = newScene(calm);
const labels = new Map<number, HTMLElement>();

function fresh() {
  game = newGame('word', auto ? 'medium' : 'easy'); scene = newScene(calm);
  if (!auto) return;
  // Words are already in the sky when the section comes into view.
  [[0, 0.24, 0.42], [2, 0.7, 0.3], [6, 0.47, 0.12]].forEach(([c, x, y]) => game.falling.push({ id: game.nextId++, card: cards[c!]!, text: cards[c!]!.word, label: cards[c!]!.word, x: x!, y: y! }));
}
function paint() {
  const size = { w: canvas.clientWidth, h: canvas.clientHeight };
  drawScene(canvas, scene, game);
  const lock = target(game), live = new Set(game.falling.map((f) => f.id));
  for (const [id, el] of labels) if (!live.has(id)) { el.remove(); labels.delete(id); }
  for (const f of game.falling) {
    let el = labels.get(f.id);
    if (!el) { el = document.createElement('span'); el.append(document.createElement('b'), ''); layer.append(el); labels.set(f.id, el); }
    const n = lock?.id === f.id ? game.buffer.length : 0;
    el.firstChild!.textContent = f.label.slice(0, n); el.lastChild!.textContent = f.label.slice(n);
    el.className = n ? 'is-lock' : '';
    const half = el.offsetWidth / 2 + 6;
    el.style.left = `${Math.min(size.w - half, Math.max(half, f.x * size.w))}px`;
    el.style.top = `${(size.h - groundOf(size)) * f.y}px`;
  }
  $('.gm-score').textContent = String(game.score); $('.gm-combo').textContent = String(game.combo); $('.gm-lives').textContent = String(auto ? 3 : game.lives);
  const k = game.killed[0];
  $('.gm-last').textContent = k ? `${k.word}: ${JSON.parse(k.meaning_vi)[0]}` : 'Bắn xong từ nào, nghĩa hiện ở đây';
}
function step(t: number) {
  raf = requestAnimationFrame(step);
  const dt = Math.min((t - last) / 1000, 0.05); last = t;
  const size = { w: canvas.clientWidth, h: canvas.clientHeight };
  if (auto && (keyIn -= dt) <= 0) {
    const aim = target(game) ?? [...game.falling].sort((a, b) => b.y - a.y)[0];
    if (aim && aim.y > 0.05) { press(game, aim.text[game.buffer.length]!); keyIn = game.buffer ? 0.17 : 1; } else keyIn = 0.2;
  }
  tick(game, dt, cards);
  for (const e of takeEvents(game)) applyEvent(scene, e, size);
  const lock = target(game);
  let aim = null;
  if (lock) { const to = toPixels(lock, size), ship = shipAt(size); aim = { x: to.x - ship.x, y: to.y - ENEMY_ABOVE * scaleOf(size) - ship.y }; }
  stepScene(scene, dt, aim);
  if (game.over) {
    const score = game.score, mine = !auto;
    auto = true; fresh();
    if (mine) { play.hidden = false; play.textContent = `Bạn được ${score} điểm, chơi lại`; input.blur(); }
  }
  paint();
}
const run = () => { const on = seen && !held && !document.hidden; if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(step); } if (!on && raf) { cancelAnimationFrame(raf); raf = 0; } };
const setHeld = (v: boolean) => { held = v; hold.setAttribute('aria-pressed', String(v)); hold.setAttribute('aria-label', v ? 'Chạy tiếp' : 'Tạm dừng'); hold.classList.toggle('is-held', v); run(); };
play.onclick = () => { auto = false; fresh(); play.hidden = true; setHeld(false); input.focus({ preventScroll: true }); };
hold.onclick = () => { setHeld(!held); if (!held && !auto) input.focus({ preventScroll: true }); };
input.oninput = () => { if (!auto && !held) for (const ch of input.value) press(game, ch); input.value = ''; };
input.onblur = () => { if (!auto) setHeld(true); };
canvas.onclick = () => { if (!auto) { setHeld(false); input.focus({ preventScroll: true }); } };
fresh(); paint();
new ResizeObserver(paint).observe(canvas);
document.fonts?.ready.then(paint);
if (calm) setHeld(true);
new IntersectionObserver(([e]) => { seen = e!.isIntersecting; if (!seen && !auto) { auto = true; play.hidden = false; play.textContent = 'Chơi thử'; fresh(); } run(); }, { threshold: 0.15 }).observe(root);
document.addEventListener('visibilitychange', run);

if (session.get()) { const enter = document.querySelector<HTMLAnchorElement>('[data-enter-app]')!; enter.textContent = 'Về Hôm nay'; }
