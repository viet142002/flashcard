// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { readSelection, sentenceAround } from '../src/content/context';
import { DEFAULT_SETTINGS } from '../src/lib/settings';

function select(html: string, nodeSel: string, from: number, to: number) {
  document.body.innerHTML = html;
  const node = document.querySelector(nodeSel)!.firstChild!;
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  return range;
}

test('câu chứa vùng chọn lấy từ khối văn bản chứa nó', () => {
  const range = select('<div><p id="a">We sat. The bank of the river is wide! Yes.</p><p>Other.</p></div>', '#a', 12, 16);
  expect(range.toString()).toBe('bank');
  expect(sentenceAround(range, 'bank')).toBe('The bank of the river is wide!');
});

test('vùng chọn trong ô nhập bị bỏ qua; trong đoạn văn thì được nhận', () => {
  select('<p id="a">The bank here</p>', '#a', 4, 8);
  expect(readSelection(document, DEFAULT_SETTINGS, null)?.pick.text).toBe('bank');
  select('<div contenteditable="true"><p id="a">The bank here</p></div>', '#a', 4, 8);
  expect(readSelection(document, DEFAULT_SETTINGS, null)).toBeNull();
});

test('vùng chọn rỗng hoặc chỉ khoảng trắng → null', () => {
  select('<p id="a">a   b</p>', '#a', 1, 4);
  expect(readSelection(document, DEFAULT_SETTINGS, null)).toBeNull();
  document.getSelection()!.removeAllRanges();
  expect(readSelection(document, DEFAULT_SETTINGS, null)).toBeNull();
});

test('ô nhập nằm trong shadow DOM của web component cũng bị bỏ qua', () => {
  document.body.innerHTML = '<p id="a">The bank here</p><div id="wc"></div>';
  const shadow = document.getElementById('wc')!.attachShadow({ mode: 'open' });
  const ta = document.createElement('textarea');
  shadow.append(ta);
  ta.focus();
  const node = document.querySelector('#a')!.firstChild!;
  const range = document.createRange();
  range.setStart(node, 4); range.setEnd(node, 8);
  const sel = document.getSelection()!;
  sel.removeAllRanges(); sel.addRange(range);
  expect(document.activeElement?.id).toBe('wc');
  expect(readSelection(document, DEFAULT_SETTINGS, null)).toBeNull();
});

test('vùng chọn trong bài đọc của web bị bỏ qua (web tự tra)', () => {
  select('<div data-flashcard-reader><p id="a">The bank here</p></div>', '#a', 4, 8);
  expect(readSelection(document, DEFAULT_SETTINGS, null)).toBeNull();
});
