// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { watchSelection } from '../src/content/watch';

let queue: (() => void)[];
let stop: () => void;
const onStart = vi.fn();
const onSettled = vi.fn();
let own: Element;
const flush = () => { queue.splice(0).forEach((f) => f()); };
const mouse = (type: string, target: EventTarget = document.body, button = 0) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, button }));
const change = () => document.dispatchEvent(new Event('selectionchange'));

beforeEach(() => {
  queue = []; onStart.mockClear(); onSettled.mockClear();
  own = document.body.appendChild(document.createElement('div'));
  stop = watchSelection(document, { onStart, onSettled, isOwn: (e) => e.composedPath().includes(own), defer: (f) => queue.push(f) });
});
afterEach(() => { stop(); document.body.innerHTML = ''; });

test('đang kéo chuột thì chưa báo gì; thả chuột ra mới báo một lần', () => {
  mouse('mousedown');
  change(); change(); change();
  flush();
  expect(onStart).toHaveBeenCalledOnce();
  expect(onSettled).not.toHaveBeenCalled();
  mouse('mouseup');
  change(); // browsers may fire one more after release
  flush();
  expect(onSettled).toHaveBeenCalledOnce();
});

test('chọn bằng bàn phím (không có chuột) vẫn được báo', () => {
  change();
  flush();
  expect(onSettled).toHaveBeenCalledOnce();
});

test('bấm vào icon hay popup của mình không tính là bắt đầu chọn mới', () => {
  mouse('mousedown', own);
  mouse('mouseup', own);
  flush();
  expect(onStart).not.toHaveBeenCalled();
  expect(onSettled).not.toHaveBeenCalled();
});

test('chuột phải hoặc cửa sổ mất tiêu điểm không làm kẹt ở trạng thái đang kéo', () => {
  mouse('mousedown', document.body, 2);
  change(); flush();
  expect(onSettled).toHaveBeenCalledTimes(1);
  mouse('mousedown');
  window.dispatchEvent(new Event('blur'));
  change(); flush();
  expect(onSettled).toHaveBeenCalledTimes(2);
});

test('sau khi dừng thì không báo nữa', () => {
  stop();
  change(); flush();
  expect(onSettled).not.toHaveBeenCalled();
});
