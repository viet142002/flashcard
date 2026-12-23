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
