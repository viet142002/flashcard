import { describe, expect, test } from 'vitest';
import { parseTable, readSource, writeTable } from '../src/lib/csv';

const cells = (body: string, d: ',' | '\t' | ';' = ',') => parseTable(body, d).map((r) => r.cells);

describe('readSource', () => {
  test('header Anki', () => {
    const s = readSource('﻿#separator:tab\n#html:true\n#tags column:3\nbank\tbờ\ta b\n');
    expect(s).toMatchObject({ delimiter: '\t', anki: true, html: true, tagsColumn: 2, skipped: 3, body: 'bank\tbờ\ta b\n' });
  });
  test('đoán dấu phân cách theo dòng đầu', () => {
    expect(readSource('a\tb, c').delimiter).toBe('\t');
    expect(readSource('a;b;c,d').delimiter).toBe(';');
    expect(readSource('a,b').delimiter).toBe(',');
    expect(readSource('a').delimiter).toBe('\t');
    expect(readSource('a,b').anki).toBe(false);
  });
});

describe('parseTable', () => {
  test('ngoặc kép, dấu phân cách và xuống dòng trong ô; bỏ dòng trống', () => {
    expect(cells('"a,b","c ""d""","e\nf"\r\n\r\ng,h,i\r\n')).toEqual([['a,b', 'c "d"', 'e\nf'], ['g', 'h', 'i']]);
  });
  test('dấu " giữa ô là ký tự thường', () => {
    expect(cells('5" pipe,ống 5"')).toEqual([['5" pipe', 'ống 5"']]);
  });
  test('số dòng tính cả header đã bỏ và ô nhiều dòng', () => {
    expect(parseTable('"a\nb",c\nd,e', ',', 2).map((r) => r.line)).toEqual([3, 5]);
  });
  test('ô không đóng ngoặc thì báo lỗi kèm số dòng', () => {
    expect(() => parseTable('a,b\n"c,d\ne,f', ',')).toThrow(/dòng 2/);
  });
});

test('dấu " không đóng đúng cuối ô là ký tự thường, không nuốt dòng sau', () => {
  expect(cells('apple\t"táo\nbanana\tchuối "ngon"\ncat\tmèo', '\t')).toEqual([['apple', '"táo'], ['banana', 'chuối "ngon"'], ['cat', 'mèo']]);
  expect(cells('run\t"run" (v.) chạy', '\t')).toEqual([['run', '"run" (v.) chạy']]);
});

test('readSource: cột guid, notetype, deck của Anki được bỏ qua', () => {
  expect(readSource('#guid column:1\n#notetype column:2\n#deck column:3\na\tb').skipColumns).toEqual([0, 1, 2]);
});

test('writeTable: quoteAll, hoặc chỉ quote khi cần', () => {
  expect(writeTable([['a', 'b"c']], ',', true)).toBe('"a","b""c"');
  expect(writeTable([['#x', '"y', 'z', 'a\tb']], '\t', false)).toBe('"#x"\t"""y"\tz\t"a\tb"');
});
