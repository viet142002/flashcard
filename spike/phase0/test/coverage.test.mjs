import test from 'node:test';
import assert from 'node:assert/strict';
import { coverage } from '../coverage.mjs';

test('gộp các từ loại của cùng một từ', () => {
  const e = (pos, meanings, ipa = '') => ({ word: 'bank', pos, ipa, meanings, examples: [] });
  assert.deepEqual(coverage([e('noun', ['bờ'], '/bæŋk/'), e('verb', ['gửi tiền'])], ['Bank', 'zzz']),
    { total: 2, found: 1, withTwoMeanings: 1, withIpa: 1, missing: ['zzz'] });
});
