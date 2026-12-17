import { describe, expect, test } from 'vitest';
import { parseTable, readSource } from '../src/lib/csv';
import { headerMapping, toAnkiFile, toCsvFile, toImportRows, type Field } from '../src/lib/transfer';
import type { Card } from '../src/types';

const one = (cells: string[], mapping: Field[], o = { html: false, anki: false }) => toImportRows([{ line: 1, cells }], mapping, o)[0];
const card = (over: Partial<Card> = {}): Card => ({ id: 'x', deck_id: 'd', word: 'bank', lemma: 'bank', meaning_vi: '["bờ sông","ngân hàng"]', ipa: '/bæŋk/', example: 'On the bank.',
  source_sentence: 'He sat, "quietly".', sentence_vi: 'Anh ấy ngồi.', source_url: 'https://a.b/c', tags: 'river, phrasal verb', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over });

describe('làm sạch', () => {
  test('gỡ HTML, sound và tách nghĩa theo dòng, không theo ; hay ,', () => {
    const r = one(['<b>bank</b>[sound:a.mp3]', '<div>bờ; sông, lạch</div><div>ngân hàng</div>'], ['word', 'meaning']);
    expect(r.word).toBe('bank');
    expect(r.meanings).toEqual(['bờ; sông, lạch', 'ngân hàng']);
  });
  test('từ từ Anki không giữ xuống dòng hay dấu cách không ngắt', () => {
    expect(one(['<b>give</b>&nbsp;up<br><i>phr</i>', 'x'], ['word', 'meaning']).word).toBe('give up phr');
  });
  test('dấu < thường không bị coi là HTML', () => {
    expect(one(['lt', 'a < b > c'], ['word', 'meaning']).meanings).toEqual(['a < b > c']);
  });
  test('bỏ dấu \' chống công thức', () => {
    expect(one(["'-ish", "'=x"], ['word', 'meaning'])).toMatchObject({ word: '-ish', meanings: ['=x'] });
  });
  test('tag: Anki tách theo khoảng trắng, còn lại theo dấu phẩy', () => {
    expect(one(['a', 'b', 'x y'], ['word', 'meaning', 'tags'], { html: false, anki: true }).tags).toBe('x, y');
    expect(one(['a', 'b', 'phrasal verb, x'], ['word', 'meaning', 'tags']).tags).toBe('phrasal verb, x');
  });
  test('chỉ giữ link http(s)', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x']) expect(one(['a', 'b', url], ['word', 'meaning', 'source_url']).source_url).toBe('');
    expect(one(['a', 'b', 'https://a.b'], ['word', 'meaning', 'source_url']).source_url).toBe('https://a.b');
  });
  test('thiếu cột thì ô rỗng', () => {
    expect(one(['a'], ['word', 'meaning']).meanings).toEqual([]);
  });
});

test('headerMapping nhận tên cột quen thuộc', () => {
  expect(headerMapping(['Word', 'meaning', 'khác'])).toEqual(['word', 'meaning', 'skip']);
  expect(headerMapping(['Từ', 'Nghĩa'])).toEqual(['word', 'meaning']);
  expect(headerMapping(['bank', 'bờ'])).toBeNull();
});

describe('xuất', () => {
  test('CSV: BOM, header, chống công thức', () => {
    const out = toCsvFile([card({ word: '=cmd', meaning_vi: '["-x"]' })]);
    expect(out.startsWith('﻿"word","meaning","ipa","example","source_sentence","sentence_vi","source_url","tags"\r\n')).toBe(true);
    expect(out).toContain('"\'=cmd","\'-x"');
  });
  test('CSV xuất rồi nhập lại ra cùng dữ liệu', () => {
    const s = readSource(toCsvFile([card()]));
    const [head, ...rows] = parseTable(s.body, s.delimiter);
    expect(toImportRows(rows, headerMapping(head.cells)!, s)[0]).toMatchObject({ word: 'bank', meanings: ['bờ sông', 'ngân hàng'], ipa: '/bæŋk/', example: 'On the bank.',
      source_sentence: 'He sat, "quietly".', sentence_vi: 'Anh ấy ngồi.', source_url: 'https://a.b/c', tags: 'river, phrasal verb' });
  });
  test('TSV cho Anki: header, escape HTML, <br>, tag', () => {
    const out = toAnkiFile([card({ example: 'a <b> & c\td' })]);
    expect(out.startsWith('#separator:tab\n#html:true\n#tags column:6\n')).toBe(true);
    expect(out).toContain('bank\tbờ sông<br>ngân hàng\t/bæŋk/\ta &lt;b&gt; &amp; c d\t');
    expect(out).toContain('river phrasal_verb');
  });
});
