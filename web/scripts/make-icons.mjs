// node scripts/make-icons.mjs: draws the app icon (two stacked flashcards) for the web app and the extension.
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const BG = rgb('#4f46e5'), BACK = rgb('#a5b4fc'), FRONT = rgb('#ffffff');

// Shapes are described on a 100x100 grid.
const inRound = (x, y, left, top, w, h, r) => Math.hypot(Math.max(left + r - x, x - (left + w - r), 0), Math.max(top + r - y, y - (top + h - r), 0)) <= r;
// The point seen from inside a shape that is turned `deg` around (cx, cy).
const unturn = (x, y, deg, cx, cy) => {
  const t = (-deg * Math.PI) / 180, dx = x - cx, dy = y - cy;
  return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)];
};
const nearLine = (x, y, [ax, ay], [bx, by], r) => {
  const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - k * (bx - ax), y - ay - k * (by - ay)) <= r;
};
const LETTER = [[[41, 66], [54, 38]], [[54, 38], [67, 66]], [[46, 57], [62, 57]]];

// Two stacked cards, the front one carrying an A.
function colorAt(x, y) {
  const [fx, fy] = unturn(x, y, 7, 54, 53);
  if (inRound(fx, fy, 30, 24, 48, 58, 9)) return LETTER.some(([a, b]) => nearLine(fx, fy, a, b, 3)) ? BG : FRONT;
  const [bx, by] = unturn(x, y, -12, 48, 51);
  return inRound(bx, by, 24, 22, 48, 58, 9) ? BACK : BG;
}

function png(size, radius) {
  const raw = Buffer.alloc(size * (size * 4 + 1)); // one filter byte per row
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const sum = [0, 0, 0]; let hits = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const x = (px + (sx + 0.5) / 4) / size, y = (py + (sy + 0.5) / 4) / size;
      if (!inRound(x, y, 0, 0, 1, 1, radius)) continue;
      colorAt(x * 100, y * 100).forEach((v, c) => { sum[c] += v; });
      hits++;
    }
    raw.set([...sum.map((v) => (hits ? Math.round(v / hits) : 0)), Math.round((hits / 16) * 255)], py * (size * 4 + 1) + 1 + px * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Full bleed for the phone icons: the system cuts its own shape and the cards stay inside the safe zone.
for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) writeFileSync(new URL(`../public/${file}`, import.meta.url), png(size, 0));
writeFileSync(new URL('../public/favicon.png', import.meta.url), png(32, 0.22));
for (const size of [16, 32, 48, 128]) writeFileSync(new URL(`../../extension/icons/${size}.png`, import.meta.url), png(size, 0.22));
