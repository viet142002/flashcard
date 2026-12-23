import { describe, expect, test } from 'vitest';
import { buildMatcher, findMatches } from '../src/lib/match';

const w = (word: string, lemma = word) => ({ id: word, word, lemma, meaning: 'n' });
const hits = (text: string, ...words: ReturnType<typeof w>[]) => findMatches(text, buildMatcher(words)).map((m) => [text.slice(m.start, m.end), m.word.id]);

describe('khớp từ đã lưu (FR-29)', () => {
  test('đúng từ, không phân biệt hoa thường, không khớp giữa từ khác', () => {
    expect(hits('Bank, embankment and bankrupt: the BANK.', w('bank'))).toEqual([['Bank', 'bank'], ['BANK', 'bank']]);
  });
  test('dạng chia theo quy tắc và sở hữu cách', () => {
    const text = "banks saved running studies stopped the bank's making";
    expect(hits(text, w('bank'), w('save'), w('run'), w('study'), w('stop'), w('make')).map((h) => h[1])).toEqual(['bank', 'save', 'run', 'study', 'stop', 'bank', 'make']);
  });
  test('khớp cả từ đã lưu lẫn từ gốc của nó', () => {
    expect(hits('He went to go home', w('went', 'go'))).toEqual([['went', 'went'], ['go', 'went']]);
  });
  test('gốc quá ngắn không kéo theo từ khác hẳn', () => {
    expect(hits('his used thing', w('hi'), w('us'), w('th'))).toEqual([]);
  });
  test('cụm từ khớp nguyên văn, ưu tiên cụm dài; từ có gạch nối', () => {
    expect(hits('Please look  up the word, look at well-known facts', w('look up'), w('look'), w('well-known')))
      .toEqual([['look  up', 'look up'], ['look', 'look'], ['well-known', 'well-known']]);
    expect(hits('look, up', w('look up'))).toEqual([]);
  });
  test('bỏ qua đoạn tiếng Việt', () => {
    expect(hits('Tôi đến bank để rút tiền', w('bank'))).toEqual([]);
    expect(hits('Bạn mở bank'.normalize('NFD'), w('bank'))).toEqual([]); // accents typed as separate marks
    expect(hits('The fiancée at the bank', w('bank'))).toEqual([['bank', 'bank']]);
  });
  test('từ có tên trùng thuộc tính của đối tượng không gây lỗi', () => {
    expect(hits('constructor toString', w('bank'))).toEqual([]);
  });
});
