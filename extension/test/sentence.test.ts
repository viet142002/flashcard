// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { countWords, extractSentence, isLookupable, shouldIgnoreTarget } from '../src/lib/sentence';
import { DEFAULT_SETTINGS } from '../src/lib/settings';

test('countWords', () => {
  expect(countWords('  give   up ')).toBe(2);
  expect(countWords('')).toBe(0);
});

test('isLookupable', () => {
  expect(isLookupable('bank')).toBe(true);
  expect(isLookupable(' give up ')).toBe(true);
  for (const bad of ['', '   ', '123', 'ngân hàng', '😀', 'a'.repeat(65), 'two\nlines']) expect(isLookupable(bad), JSON.stringify(bad)).toBe(false);
});

describe('extractSentence', () => {
  const block = 'We sat. The bank of the river is wide! Yes.';
  test('lấy câu chứa vùng chọn', () => {
    expect(extractSentence(block, 12, 16)).toBe('The bank of the river is wide!');
    expect(extractSentence(block, 3, 6)).toBe('We sat.');
    expect(extractSentence(block, 40, 43)).toBe('Yes.');
  });
  test('không dấu câu thì lấy cả đoạn; xuống dòng cũng là ranh giới', () => {
    expect(extractSentence('no punctuation here', 3, 14)).toBe('no punctuation here');
    expect(extractSentence('first line\nsecond line has bank', 27, 31)).toBe('second line has bank');
  });
  test('chuỗi rất dài vẫn ≤ 300 ký tự và chứa vùng chọn', () => {
    const long = 'x'.repeat(1000) + ' bank ' + 'y'.repeat(1000);
    const out = extractSentence(long, 1001, 1005);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out).toContain('bank');
  });
  test('viết tắt không bị coi là hết câu', () => {
    expect(extractSentence('Dr. Smith went home.', 4, 9)).toBe('Dr. Smith went home.');
    expect(extractSentence('We met Mr. Lee. He left.', 16, 18)).toBe('He left.');
  });
});

describe('shouldIgnoreTarget', () => {
  const html = (s: string) => { document.body.innerHTML = s; return document.body.firstElementChild!; };
  test('ô nhập và vùng soạn thảo bị bỏ qua', () => {
    expect(shouldIgnoreTarget(html('<input>'), 'a.com', DEFAULT_SETTINGS)).toBe(true);
    expect(shouldIgnoreTarget(html('<input type="password">'), 'a.com', DEFAULT_SETTINGS)).toBe(true);
    expect(shouldIgnoreTarget(html('<textarea></textarea>'), 'a.com', DEFAULT_SETTINGS)).toBe(true);
    expect(shouldIgnoreTarget(html('<select></select>'), 'a.com', DEFAULT_SETTINGS)).toBe(true);
    const ce = html('<div contenteditable="true"><p id="in">x</p></div>');
    expect(shouldIgnoreTarget(ce.querySelector('#in'), 'a.com', DEFAULT_SETTINGS)).toBe(true);
  });
  test('đoạn văn thường không bị bỏ qua; contenteditable=false cũng không', () => {
    expect(shouldIgnoreTarget(html('<p>x</p>'), 'a.com', DEFAULT_SETTINGS)).toBe(false);
    expect(shouldIgnoreTarget(html('<div contenteditable="false"><p>x</p></div>').firstElementChild, 'a.com', DEFAULT_SETTINGS)).toBe(false);
    expect(shouldIgnoreTarget(null, 'a.com', DEFAULT_SETTINGS)).toBe(false);
  });
  test('trang đã tắt, không phân biệt hoa thường', () => {
    const s = { ...DEFAULT_SETTINGS, disabledHosts: ['news.example.com'] };
    expect(shouldIgnoreTarget(html('<p>x</p>'), 'News.Example.com', s)).toBe(true);
    expect(shouldIgnoreTarget(html('<p>x</p>'), 'other.com', s)).toBe(false);
  });
});
