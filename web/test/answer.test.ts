import { describe, expect, test } from 'vitest';
import { choiceOptions, diffChars, distinctMeanings, isCorrect, primaryMeaning, shuffle } from '../src/lib/answer';
import type { Card } from '../src/types';

const card = (id: string, meanings: string[]): Card => ({ id, deck_id: 'd', word: id, lemma: id, meaning_vi: JSON.stringify(meanings), ipa: '', example: '',
  source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });
const bank = { word: 'Bank', lemma: 'bank' };

describe('isCorrect', () => {
  test('bỏ qua hoa thường và khoảng trắng thừa', () => {
    expect(isCorrect('  bank ', bank)).toBe(true);
    expect(isCorrect('give   up', { word: 'give up', lemma: 'give up' })).toBe(true);
    expect(isCorrect('', bank)).toBe(false);
  });
  test('nhận cả word và lemma', () => {
    const went = { word: 'went', lemma: 'go' };
    expect(isCorrect('went', went)).toBe(true);
    expect(isCorrect('go', went)).toBe(true);
    expect(isCorrect('gone', went)).toBe(false);
  });
  test('dấu nháy cong khớp nháy thẳng', () => {
    expect(isCorrect("don't", { word: 'don’t', lemma: 'don’t' })).toBe(true);
  });
});

test('thiếu một chữ chỉ đánh dấu chữ đó', () => {
  const d = diffChars('bnk', 'bank');
  expect(d.typed.every((m) => m.ok)).toBe(true);
  expect(d.target.filter((m) => !m.ok).map((m) => m.ch)).toEqual(['a']);
});

test('đáp án: một nghĩa đúng, ba nhiễu, không trùng, không lấy nghĩa khác của thẻ đang hỏi', () => {
  const asked = card('bank', ['bờ sông', 'ngân hàng']);
  const pool = [asked, card('a', ['ngân hàng']), card('b', ['mèo']), card('c', ['Mèo ']), card('d', ['chó']), card('e', ['cá']), card('f', ['chim']), card('g', [])];
  for (let i = 0; i < 30; i++) {
    const out = choiceOptions(asked, pool);
    expect(out).toHaveLength(4);
    expect(out).toContain('bờ sông');
    expect(out).not.toContain('ngân hàng');
    expect(new Set(out.map((m) => m.trim().toLowerCase())).size).toBe(4);
  }
});

test('distinctMeanings bỏ thẻ không nghĩa và nghĩa trùng', () => {
  expect(distinctMeanings([card('1', ['a']), card('2', ['A ']), card('3', ['b']), card('4', [])])).toBe(2);
  expect(primaryMeaning(card('4', []))).toBe('');
});

test('shuffle trả mảng mới, đủ phần tử', () => {
  const src = [1, 2, 3, 4];
  const out = shuffle(src, () => 0);
  expect(src).toEqual([1, 2, 3, 4]);
  expect(out).not.toEqual(src);
  expect([...out].sort()).toEqual(src);
});
