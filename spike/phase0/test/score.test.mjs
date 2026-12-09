import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../score.mjs';
import { toCsv, parseCsv } from '../csv.mjs';

test('câu lỗi tính là sai', () => {
  const s = summarize([
    { model: 'a', ok: '1', ms: 900, valid: true },
    { model: 'a', ok: '', ms: 5000, valid: false },
  ]);
  assert.deepEqual(s.a, { total: 2, valid: 1, correct: 1, p95ms: 5000 });
});

test('CSV đi và về giữ dấu phẩy, nháy kép, xuống dòng', () => {
  const rows = [{ a: 'x, "y"\nz', b: '1' }];
  assert.deepEqual(parseCsv(toCsv(rows, ['a', 'b'])), rows);
});

test('CSV vô hiệu hoá ô công thức', () => {
  assert.deepEqual(parseCsv(toCsv([{ a: '=1+1' }, { a: '@x' }], ['a'])), [{ a: "'=1+1" }, { a: "'@x" }]);
});

test('đọc được CSV Excel lưu với dấu chấm phẩy', () => {
  assert.deepEqual(parseCsv('﻿a;b\r\n"x,1";1\r\n'), [{ a: 'x,1', b: '1' }]);
});
