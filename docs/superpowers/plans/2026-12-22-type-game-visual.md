# Nâng cấp hình ảnh game Gõ chữ: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Game Gõ chữ (FR-20) có tàu, khiên, vật thể, đạn, nổ, âm thanh và kỷ lục, luật chơi giữ nguyên.

**Architecture:** `typegame.ts` giữ luật và phát sự kiện. `gamescene.ts` biến sự kiện thành trạng thái hiệu ứng (hàm thuần), `gamedraw.ts` vẽ trạng thái đó lên canvas nằm dưới lớp chữ DOM, `gamesound.ts` phát âm thanh. `Game.tsx` nối tất cả trong một vòng `requestAnimationFrame`.

**Tech Stack:** React 19, TypeScript, Canvas 2D, Web Audio API, Vitest (happy-dom). Không thêm dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-type-game-visual-design.md`

## Global Constraints

- Chỉ sửa `web/`, `docs/`, `AGENTS.md`. Không đổi API, D1, extension, `package.json`. Không thêm file ảnh, âm thanh.
- Giữ nguyên: hai kiểu chơi, ba tốc độ, 3 mạng, cách tính điểm và chuỗi, sidebar nghĩa, luyện lại, tạm dừng, không đổi lịch ôn.
- Hiệu ứng không chặn phím: `press` cập nhật luật ngay, hình chạy theo sau.
- Tối đa 200 hạt cùng lúc; độ phân giải canvas tối đa 2x.
- Giao diện tiếng Việt, sáng/tối theo hệ thống. Nội dung thẻ chỉ hiển thị dạng text, không `innerHTML`.
- Giảm chuyển động: không rung, không hạt, sao đứng yên, lửa không nhấp nháy, tàu không giật. Vẫn có tia mờ dần, điểm bay, nghĩa của từ bị rơi.
- happy-dom không có `Path2D`, `AudioContext`, và `getContext('2d')` trả `null`: không tạo các thứ này ở cấp module, và game phải chạy được khi thiếu chúng.
- Lệnh chạy trong `web/`. Làm trên nhánh `feat/type-game-visual` tạo từ `main`.
- Commit: theo `AGENTS.md` phải được chủ dự án đồng ý (hỏi một lần trước Task 1); không thêm dòng `Co-Authored-By`.

## Review Focus

1. Bấm nút Âm thanh khi đang chơi: ô nhập mất focus làm game tự tạm dừng. Phải chơi tiếp bình thường. (Task 5)
2. Nhấn Esc trong lúc tàu nổ hoặc ở bảng bắt đầu: không được chuyển sang "Đã tạm dừng" rồi cho chơi tiếp ván đã hết. (Task 4)
3. Hai từ chạm đáy cùng khung hình khi còn 1 mạng: số mạng dừng ở 0, không âm. (Task 1)
4. Thẻ không có nghĩa bị rơi: chỉ hiện từ, không hiện "cat = ". (Task 2)
5. Giá trị kỷ lục trong `localStorage` bị hỏng: coi là 0. (Task 3)

---

### Task 1: Sự kiện và vị trí trong luật chơi

**Files:**
- Modify: `web/src/lib/typegame.ts`, `web/src/styles.css` (`.game-fall`)
- Test: `web/test/typegame.test.ts`

**Interfaces — Produces:**
```ts
export type GameEvent =
  | { type: 'hit'; id: number; x: number; y: number; combo: number }              // đúng một ký tự, từ chưa xong
  | { type: 'kill'; id: number; card: Card; x: number; y: number; points: number; combo: number } // combo sau khi cộng
  | { type: 'typo' }
  | { type: 'crash'; card: Card; x: number; last: boolean };                      // last: vừa hết mạng
// Game có thêm trường: events: GameEvent[]
export function takeEvents(g: Game): GameEvent[]; // trả danh sách đang chờ và làm rỗng
export const labelOf: (c: Card, mode: GameMode) => string; // hàm cũ, nay export
```
`Falling.x` từ nay là **tâm** của từ (0..1), không còn là mép trái.

- [ ] **Step 1: Viết test**

Thêm vào `typegame.test.ts`; sửa test "long labels..." thành test thứ tư dưới đây.

```ts
const put = (g: ReturnType<typeof newGame>, id: number, word: string, x: number, y: number) =>
  g.falling.push({ id, card: card(String(id), word), text: word, label: word, x, y });

it('emits hit for each letter, kill for the last one, typo for a wrong key; taking them empties the queue', () => {
  const g = newGame(); put(g, 1, 'cat', 0.5, 0.3);
  typeAll(g, 'caz'); typeAll(g, 't');
  const ev = takeEvents(g);
  expect(ev.map((e) => e.type)).toEqual(['hit', 'hit', 'typo', 'kill']);
  expect(ev[0]).toMatchObject({ id: 1, x: 0.5, y: 0.3 });
  expect(ev[3]).toMatchObject({ id: 1, points: 3, combo: 1 });
  expect(takeEvents(g)).toEqual([]);
});
it('emits crash, and marks the one that ends the game', () => {
  const g = newGame(); g.spawnIn = 99; g.lives = 2;
  put(g, 1, 'cat', 0.2, 0.999); tick(g, 1, []);
  put(g, 2, 'dog', 0.8, 0.999); tick(g, 1, []);
  expect(takeEvents(g)).toMatchObject([{ type: 'crash', x: 0.2, last: false }, { type: 'crash', x: 0.8, last: true }]);
});
it('two words landing together on the last life stop at zero lives', () => {
  const g = newGame(); g.spawnIn = 99; g.lives = 1;
  put(g, 1, 'cat', 0.2, 0.999); put(g, 2, 'dog', 0.8, 0.999); tick(g, 1, []);
  expect(g.lives).toBe(0); expect(g.missed).toHaveLength(1);
});
it.each([0, 0.999])('long labels stay on screen around their centre (random %s)', (r) => {
  const g = newGame('meaning'); tick(g, 0.6, [card('1', 'cat', null, `["${'a'.repeat(40)}"]`)], () => r);
  const { x, label } = g.falling[0]!; const half = label.length * 0.012;
  expect(x - half).toBeGreaterThanOrEqual(0); expect(x + half).toBeLessThanOrEqual(1);
});
it('a new word takes the candidate farthest from words still near the top', () => {
  const g = newGame(); put(g, 9, 'dog', 0.5, 0.1);
  const picks = [0, 0.5, 0.45, 0.95]; let i = 0; // the first pick chooses the card, then three positions
  tick(g, 0.6, [card('1', 'cat')], () => picks[i++]!);
  expect(g.falling[1]!.x).toBeGreaterThan(0.8);
});
```

- [ ] **Step 2: Chạy `npx vitest run test/typegame.test.ts`.** Expected: FAIL, `takeEvents` chưa có.

- [ ] **Step 3: Sửa `typegame.ts`**

- Thả từ: `half = Math.min(0.46, label.length * 0.012 + 0.04)`; ứng viên `x = half + random() * (1 - 2 * half)`. Luôn gọi `random()` đúng 3 lần cho vị trí. Chọn ứng viên có khoảng cách nhỏ nhất tới các từ có `y < 0.35` là lớn nhất; không có từ nào thì lấy ứng viên đầu.
- `press`: từ hoàn thành chỉ phát `kill`, không phát thêm `hit`. `hit` lấy vị trí của `target(g)` sau khi cập nhật buffer.
- `tick`: khi `lives` về 0 thì đặt `over` và thoát vòng lặp ngay.

- [ ] **Step 4: Sửa CSS**

`.game-fall`: `transform: translate(-50%, -100%)`. `.locked`: `translate(-50%, -100%) scale(1.18)`, `transform-origin: center bottom`.

- [ ] **Step 5: Chạy `npm run typecheck` và `npm test`.** Expected: PASS toàn bộ.

- [ ] **Step 6: Commit** `feat(web): typing game emits events and centres words (FR-20)`

---

### Task 2: Trạng thái cảnh và hiệu ứng

**Files:**
- Create: `web/src/lib/gamescene.ts`
- Test: `web/test/gamescene.test.ts`

**Interfaces:**
- Consumes: `GameEvent`, `GameMode`, `labelOf` từ Task 1.
- Produces:
```ts
export const GROUND = 96;         // px dưới mép khiên, dành cho tàu và chữ đang gõ
export const ENEMY_ABOVE = 56;    // px từ đáy nhãn chữ lên tâm vật thể
export const MAX_PARTICLES = 200;
export interface Size { w: number; h: number }
export interface Point { x: number; y: number }
export type EnemyKind = 'drone' | 'rock' | 'cruiser';
export type Tier = 0 | 1 | 2;
export interface Beam { from: Point; to: Point; ttl: number; big: boolean; tier: Tier }
export interface Particle { x: number; y: number; vx: number; vy: number; ttl: number; life: number; color: 'beam' | 'rock' | 'danger' }
export interface FloatText { x: number; y: number; text: string; ttl: number; life: number; kind: 'points' | 'missed' }
export interface Scene {
  calm: boolean; time: number; angle: number; recoil: number; shake: number; tier: Tier; shipGone: boolean;
  glow: Map<number, number>; // id từ -> giây còn chớp sáng
  beams: Beam[]; particles: Particle[]; floats: FloatText[];
}
export function newScene(calm: boolean): Scene;
export function toPixels(p: Point, size: Size): Point;          // x*w, y*(h-GROUND): đáy nhãn chữ
export function shipAt(size: Size): Point;                      // { x: w/2, y: h-GROUND+34 }
export function enemyKind(text: string, mode: GameMode): EnemyKind; // 1-5 drone, 6-9 rock, >=10 cruiser; 'meaning' luôn rock
export function tierOf(combo: number): Tier;                    // <5: 0, 5-9: 1, >=10: 2
export function applyEvent(s: Scene, e: GameEvent, size: Size, random?: () => number): void;
export function stepScene(s: Scene, dt: number, aim: Point | null): void; // aim: pixel tương đối so với tàu
```

- [ ] **Step 1: Viết test**

```ts
import { describe, expect, it } from 'vitest';
import { applyEvent, enemyKind, MAX_PARTICLES, newScene, stepScene, tierOf, toPixels } from '../src/lib/gamescene';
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
    expect(s.particles).toHaveLength(24); expect(s.floats.map((f) => f.text)).toEqual(['+12']);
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
```

- [ ] **Step 2: Chạy `npx vitest run test/gamescene.test.ts`.** Expected: FAIL, không có module.

- [ ] **Step 3: Viết `gamescene.ts`** với các giá trị:

| Sự kiện | Hiệu ứng |
| --- | --- |
| `hit` | tia nhỏ 0,12 s; `glow` 0,12 s; `recoil` 0,08 s |
| `kill` | tia lớn 0,2 s; 24 hạt `rock` tốc độ 60–220 px/s, sống 0,4–0,8 s; chữ `+điểm` 0,8 s; `tier = tierOf(combo)` |
| `typo` | `recoil` 0,15 s; `tier` 0 |
| `crash` | `shake` 0,25 s; 12 hạt `danger`; chữ nghĩa 2 s ngay trên mép khiên; `tier` 0; `last` thì thêm 60 hạt `danger` tại tàu và `shipGone` |

- Tia đi từ `shipAt` tới tâm vật thể (`toPixels` trừ `ENEMY_ABOVE`). Nghĩa lấy từ `labelOf(card, 'meaning')`.
- Vượt giới hạn thì bỏ hạt cũ nhất. Chữ bay lên 20 px/s; hạt chịu trọng lực 120 px/s².
- Góc: `atan2(aim.x, -aim.y)`, tiến dần với hệ số `1 - exp(-12 * dt)`. `calm` thì vẫn xoay.

- [ ] **Step 4: Chạy lại test và `npm run typecheck`.** Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): typing game effect scene (FR-20)`

---

### Task 3: Kỷ lục

**Files:**
- Create: `web/src/lib/gamebest.ts`
- Modify: `web/src/lib/account.ts`, `web/src/pages/Game.tsx`, `web/test/helpers.tsx`
- Test: `web/test/gamebest.test.ts`, `web/test/game.test.tsx`

**Interfaces — Produces:**
```ts
export function readBest(mode: GameMode, level: Level): number;                  // khoá `game.best.<mode>.<level>`; hỏng hoặc thiếu: 0
export function saveBest(mode: GameMode, level: Level, score: number): boolean;  // true khi score > kỷ lục cũ, và đã lưu
export function clearBests(): void;                                              // xoá mọi khoá bắt đầu bằng 'game.best.'
// test/helpers.tsx: thay requestAnimationFrame (vi.stubGlobal) để test tự chạy từng khung; trả hàm chạy n khung
export function manualFrames(): (n: number) => void;
```

- [ ] **Step 1: Viết test**

```ts
// gamebest.test.ts — beforeEach: localStorage.clear()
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
```

```tsx
// game.test.tsx — beforeEach: localStorage.clear(); afterEach: vi.unstubAllGlobals()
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
```

- [ ] **Step 2: Chạy hai file test.** Expected: FAIL, không có `gamebest`.

- [ ] **Step 3: Viết `gamebest.ts` và `manualFrames`.** `manualFrames` giữ callback đang chờ (và bỏ nó khi `cancelAnimationFrame`). Mỗi khung gọi callback trong một `act` riêng với `t = Math.max(t, performance.now()) + 100`.

- [ ] **Step 4: Nối vào app**

- `clearLocal`: gọi `clearBests()` sau khi transaction xong. Hàm này phục vụ cả đăng xuất và đổi tài khoản.
- `Game.tsx`: khi ván vừa hết, nếu `only === null` thì gọi `saveBest(g.mode, g.level, g.score)` đúng một lần. Dưới dòng "Hết mạng..." hiện "Kỷ lục mới!" hoặc "Kỷ lục: N" (N > 0). Ván luyện lại không hiện dòng này.

- [ ] **Step 5: Chạy `npm run typecheck` và `npm test`.** Expected: PASS.

- [ ] **Step 6: Commit** `feat(web): typing game keeps a local best score (FR-20)`

---

### Task 4: Vẽ cảnh và kết thúc ván

**Files:**
- Create: `web/src/lib/gamedraw.ts`
- Modify: `web/src/pages/Game.tsx`, `web/src/styles.css`
- Test: `web/test/game.test.tsx`

**Interfaces:**
- Consumes: toàn bộ `gamescene.ts`, `takeEvents`, `target`, `saveBest`.
- Produces:
```ts
export interface View { falling: Falling[]; mode: GameMode; lives: number }
export function drawScene(canvas: HTMLCanvasElement, scene: Scene, view: View): void; // không có context: không làm gì
```

- [ ] **Step 1: Viết test**

```tsx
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
```

- [ ] **Step 2: Chạy `npx vitest run test/game.test.tsx`.** Expected: FAIL ở hai test mới (chưa có quãng nổ 0,9 giây, chưa báo từ bị rơi).

- [ ] **Step 3: Viết `gamedraw.ts`**

Tạo `Path2D` khi vẽ lần đầu, giữ lại dùng tiếp. Toạ độ quanh tâm (0,0), đơn vị px:

```ts
const SHIP = 'M0 -26 L7 -8 L24 12 L9 8 L5 16 L-5 16 L-9 8 L-24 12 L-7 -8 Z';
const COCKPIT = 'M0 -14 L4 -3 L0 3 L-4 -3 Z';
const DRONE = 'M-8 -6 L8 -6 L12 2 L5 10 L-5 10 L-12 2 Z M-12 0 L-24 -6 L-20 8 Z M12 0 L24 -6 L20 8 Z';
const ROCK = 'M-20 -4 L-12 -17 L4 -20 L18 -10 L21 5 L10 18 L-7 19 L-19 10 Z';
const CRATERS = 'M-6 -6 a4 4 0 1 0 .1 0 Z M7 5 a3 3 0 1 0 .1 0 Z';
const CRUISER = 'M-38 -4 L-22 -13 L22 -13 L38 -4 L26 8 L12 6 L6 15 L-6 15 L-12 6 L-26 8 Z';
const WINDOWS = 'M-16 -6 h6 v4 h-6 Z M-3 -6 h6 v4 h-6 Z M10 -6 h6 v4 h-6 Z';
```

- Kích thước: `clientWidth/clientHeight` nhân `min(devicePixelRatio, 2)`; chỉ gán `width/height` khi khác. Kích thước 0 thì bỏ qua.
- Thứ tự vẽ: 40 sao (vị trí cố định, trôi theo `scene.time`), vật thể, tia, khiên, tàu, hạt, chữ bay.
- Rung chỉ dời canvas tối đa 6 px và giảm dần; chữ DOM đứng yên để vẫn đọc được.
- Thiên thạch xoay chậm theo `scene.time` và `id`. Vật thể có `glow` thì tô màu tia.
- Khiên: cung tròn trên tàu, độ mờ theo mạng 3/2/1 là 0,9/0,55/0,25; còn 2 mạng vẽ 2 vết nứt, còn 1 mạng vẽ 4; 0 mạng không vẽ.
- Lửa đuôi: dài 10–16 px theo `scene.time`, màu theo `scene.tier`. `shipGone` thì không vẽ tàu.
- Chữ bay: font 600 15px, kẹp ngang theo `measureText` để không tràn khung, có nền đặc màu `--surface` cho `missed`.
- Màu đọc từ biến CSS của canvas. Khai báo ở `:root`, hai bộ sáng và tối:

| Biến | Sáng | Tối |
| --- | --- | --- |
| `--game-sky-1` | `#dfe7ff` | `#0b0d1a` |
| `--game-sky-2` | `#f6f7fb` | `#1a1f3d` |
| `--game-star` | `#a9b6e0` | `#8d97c9` |
| `--game-ship` | `#3b4a80` | `#d5dcff` |
| `--game-rock` | `#7b7f99` | `#8c90ad` |
| `--game-beam-0` | `#3b5bdb` | `#7c93ff` |
| `--game-beam-1` | `#0b7285` | `#3bc9db` |
| `--game-beam-2` | `#d9480f` | `#ffa94d` |

- [ ] **Step 4: Nối vào `Game.tsx`**

- `Phase` thêm `'ending'`. Vòng lặp chạy khi `playing` hoặc `ending`; effect phụ thuộc vào giá trị "đang chạy", không vào `phase`, để vòng lặp không khởi động lại giữa hai trạng thái.
- Mỗi khung hình theo đúng thứ tự:

```ts
if (!g.over) tick(g, dt, poolRef.current);
for (const e of takeEvents(g)) { applyEvent(scene, e, size); note(e); }
stepScene(scene, dt, aim);
drawScene(canvas, scene, g);
if (g.over) {
  if (endLeft === null) { endLeft = 0.9; saveRecordOnce(); setPhase('ending'); }
  else if ((endLeft -= dt) <= 0) { setPhase('idle'); return; }
}
```

- Sau đoạn trên: tăng bộ đếm `frame` để cập nhật chữ DOM, rồi xin khung kế tiếp. Dòng `return` không xin khung nữa.
- `note` giữ câu cho `role="status"`: kill là "Đã bắn <từ>", crash là "Rơi mất <từ>"; phase `idle` sau ván là "Hết mạng.".
- `endLeft` và `scene` nằm trong ref, đặt lại trong `start`. `calm` đọc từ `matchMedia('(prefers-reduced-motion: reduce)')` lúc `start`.
- Esc chỉ tạm dừng khi đang `playing`.
- `<canvas className="game-canvas" aria-hidden="true">` là con đầu tiên của `.game-field`.
- Từ rơi: `left: x*100%`, `top: calc((100% - ${GROUND}px) * ${y})`.
- Chuỗi: `<span key={tierOf(g.combo)} className="game-combo">`, có animation nảy 0,25 s khi bậc là 1 hoặc 2.

- [ ] **Step 5: Sửa CSS**

`.game-field` nền `linear-gradient(var(--game-sky-1), var(--game-sky-2))`; `.game-canvas` phủ kín, `pointer-events: none`. Nhãn chữ giữ nền đặc `--bg`. Dưới 900 px: `.game-fall` cỡ `.95rem`, `.locked` không phóng to. Thêm `.game-combo` vào khối `prefers-reduced-motion`.

- [ ] **Step 6: Chạy `npm run typecheck`, `npm test`, `npm run build`.** Expected: PASS.

- [ ] **Step 7: Commit** `feat(web): draw the typing game scene on canvas (FR-20)`

---

### Task 5: Âm thanh

**Files:**
- Create: `web/src/lib/gamesound.ts`
- Modify: `web/src/pages/Game.tsx`
- Test: `web/test/gamesound.test.ts`, `web/test/game.test.tsx`

**Interfaces — Produces:**
```ts
export type SoundName = 'hit' | 'kill' | 'combo5' | 'combo10' | 'typo' | 'crash' | 'over';
export interface GameSound { play(name: SoundName): void; on(): boolean; setOn(on: boolean): void } // khoá 'game.sound' = 'off' khi tắt
export function soundsFor(e: GameEvent): SoundName[];
export function createSound(makeContext?: () => AudioContext): GameSound; // mặc định () => new AudioContext()
// TypeGame nhận thêm prop tuỳ chọn: sound?: GameSound (mặc định một instance dùng chung của module Game.tsx)
```

- [ ] **Step 1: Viết test**

```ts
// gamesound.test.ts — beforeEach: localStorage.clear()
const c = { id: '1', word: 'cat' } as Card;
const kill = (combo: number): GameEvent => ({ type: 'kill', id: 1, card: c, x: 0, y: 0, points: 3, combo });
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
```

```tsx
// game.test.tsx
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
```

- [ ] **Step 2: Chạy hai file test.** Expected: FAIL, không có `gamesound`.

- [ ] **Step 3: Viết `gamesound.ts`**

Mở `AudioContext` ở lần `play` đầu tiên; lỗi thì nhớ là không có và không thử lại. Context đang `suspended` thì gọi `resume()` và bỏ qua lỗi. Mỗi nốt là một oscillator, âm lượng giảm dần về 0:

| Tên | Sóng | Tần số (Hz) | Dài (s) | Gain đầu |
| --- | --- | --- | --- | --- |
| hit | square | 880 | 0,04 | 0,03 |
| kill | sawtooth | 220 xuống 55 | 0,25 | 0,08 |
| combo5 | triangle | 660, rồi 880 | 0,09 mỗi nốt | 0,08 |
| combo10 | triangle | 880, rồi 1175 | 0,09 mỗi nốt | 0,08 |
| typo | square | 110 | 0,1 | 0,04 |
| crash | sawtooth | 90 xuống 40 | 0,35 | 0,1 |
| over | triangle | 440, 330, 220 | 0,18 mỗi nốt | 0,08 |

- [ ] **Step 4: Nối vào `Game.tsx`**

Trong vòng lặp sự kiện: `soundsFor(e).forEach(sound.play)`. Nút "Âm thanh" trên thanh điểm có ở mọi trạng thái, `aria-pressed` theo `on()`, và `onMouseDown` gọi `preventDefault()` để ô nhập không mất focus. Hai nút nằm sát phải: chuyển `margin-left: auto` từ `.game-hud button` sang nút Âm thanh.

- [ ] **Step 5: Chạy `npm run typecheck`, `npm test`, `npm run build`.** Expected: PASS.

- [ ] **Step 6: Commit** `feat(web): typing game sound effects (FR-20)`

---

### Task 6: Xem thật và cập nhật tài liệu

**Files:**
- Modify: `docs/frd.md` (dòng FR-20), `docs/screens.md`, `AGENTS.md` (mục 5)

- [ ] **Step 1: Chạy app không chạm API thật**

Chạy `npm run dev` với `VITE_API_BASE=http://127.0.0.1:9`. Trên localhost, trong console: đặt `localStorage.token = 'dev'`, tải lại, rồi thêm khoảng 30 thẻ vào bảng `cards` của IndexedDB `flashcard`. Thẻ cần có từ ngắn, từ 10–16 ký tự, nghĩa dài hơn 28 ký tự, và một thẻ không có nghĩa. Mở `#/game`.

- [ ] **Step 2: Xem và ghi kết quả từng dòng; lỗi thì sửa rồi xem lại**

- Sáng và tối: chữ, tàu, vật thể, tia đều rõ.
- Mỗi hàng trong bảng "Phản hồi theo hành động" của spec xảy ra đúng, cả hai kiểu chơi.
- Tia chạm đúng vật thể; vật thể nằm ngay trên chữ của nó.
- Rộng 360 px và 1280 px: nhãn dài không tràn khung, nhãn không che nhau tới mức không đọc được.
- Mức Khó, một phút: thời gian khung hình trung vị dưới 20 ms (đo bằng `requestAnimationFrame` trong console).
- Giảm chuyển động: đúng Global Constraints.
- Tạm dừng, chuyển tab rồi quay lại, đổi cỡ cửa sổ khi đang chơi: không lỗi console.
- Âm thanh: nhờ chủ dự án nghe thử, agent không tự xác nhận được.

- [ ] **Step 3: Cập nhật tài liệu**

- `frd.md` FR-20, thêm: "có cảnh 2D (tàu, khiên, vật thể, đạn, nổ), âm thanh tắt được, kỷ lục lưu trên máy theo kiểu chơi và tốc độ".
- `screens.md`: thêm dòng `| A10 | Gõ chữ | Web | FR-20 |`; sửa số màn thành "14 màn hình: 4 trên extension, 9 dùng chung cho web và app Android, 1 chỉ có trên web"; thêm mục "### A10. Gõ chữ" sau A9, mô tả bố cục, phản hồi, kỷ lục, âm thanh, giảm chuyển động theo spec.
- `AGENTS.md` mục 5, cuối dòng ngoại lệ, thêm: "Ngày 22/12/2026: nâng cấp hình ảnh, âm thanh và kỷ lục cho game này." Mục 1: đổi "A1–A9" thành "A1–A10".

- [ ] **Step 4: Chạy lại `npm run typecheck`, `npm test`, `npm run build`.** Expected: PASS.

- [ ] **Step 5: Commit** `docs: typing game visuals, sound and record (FR-20)`
