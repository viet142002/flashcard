import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Without its fade the typo flash stays on screen as a red border.
test('reduced motion keeps the typo flash fading out', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const reduced = css.split('\n').find((l) => l.startsWith('@media (prefers-reduced-motion: reduce) { .game-'))!;
  expect(reduced).toContain('.game-detail');
  expect(reduced).not.toContain('.game-flash');
});

// The CSS minifier keeps only the last of the pair: with -webkit- last, Chrome got no blur at all.
test('the tab bar blur keeps the unprefixed property last', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  expect(css).toMatch(/-webkit-backdrop-filter: blur\(16px\); backdrop-filter: blur\(16px\);/);
});

test('a tap shows no square highlight behind round controls', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  expect(css).toMatch(/a, button, summary, label \{ -webkit-tap-highlight-color: transparent; \}/);
});

// Motion is opt-out by the system: every new animation lives in the no-preference block.
test('page, tab and card animations only run without reduced motion', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const motion = css.split('@media (prefers-reduced-motion: no-preference)')[1] ?? '';
  for (const name of ['page-in', 'tab-pop', 'card-flip', 'card-in', 'sheet-up']) {
    expect(motion).toContain(`@keyframes ${name}`);
    expect(css.split('@media (prefers-reduced-motion: no-preference)')[0]).not.toContain(name);
  }
  // A transform left behind would trap fixed sheets and toasts inside the page.
  expect(motion).not.toMatch(/animation: page-in[^;]*(both|forwards)/);
});
