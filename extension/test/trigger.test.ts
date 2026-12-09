import { beforeEach, describe, expect, test } from 'vitest';
import { createTrigger } from '../src/lib/trigger';
import { DEFAULT_SETTINGS } from '../src/lib/settings';
import type { PickedText, Settings } from '../src/types';

const pick = (text: string, left = 10): PickedText => ({ text, words: text.trim().split(/\s+/).length, rect: { left, top: 0, right: left + 20, bottom: 10 } });

let now = 0;
let timers: { at: number; fn: () => void; id: number }[] = [];
let nextId = 1;
const events: string[] = [];
let settings: Settings;
const advance = (ms: number) => {
  const target = now + ms;
  for (;;) {
    const due = timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    timers = timers.filter((t) => t !== due);
    now = due.at;
    due.fn();
  }
  now = target;
};
const make = () => createTrigger({
  getSettings: () => settings,
  setTimer: ((fn: () => void, ms: number) => { const id = nextId++; timers.push({ at: now + ms, fn, id }); return id; }) as unknown as typeof setTimeout,
  clearTimer: ((id: number) => { timers = timers.filter((t) => t.id !== id); }) as unknown as typeof clearTimeout,
  onIcon: (s) => events.push(`icon:${s.text}`),
  onOpen: (s) => events.push(`open:${s.text}`),
  onHide: () => events.push('hide'),
});

beforeEach(() => { now = 0; timers = []; events.length = 0; settings = { ...DEFAULT_SETTINGS }; });

describe('kiểu bấm icon', () => {
  test('một từ → icon, không bao giờ tự mở', () => {
    const t = make();
    t.select(pick('bank'));
    advance(5000);
    expect(events).toEqual(['icon:bank']);
  });
});

describe('kiểu tự động', () => {
  beforeEach(() => { settings = { ...DEFAULT_SETTINGS, mode: 'auto', delayMs: 500 }; });
  test('mở đúng sau N ms, một lần', () => {
    const t = make();
    t.select(pick('bank'));
    advance(499);
    expect(events).toEqual([]);
    advance(1);
    expect(events).toEqual(['open:bank']);
    advance(5000);
    expect(events).toEqual(['open:bank']);
  });
  test('đổi vùng chọn ở 300 ms: lần cũ huỷ, lần mới tính lại từ 0', () => {
    const t = make();
    t.select(pick('bank'));
    advance(300);
    t.select(pick('river', 50));
    advance(499);
    expect(events).toEqual([]);
    advance(1);
    expect(events).toEqual(['open:river']);
  });
  test('bỏ chọn ở 200 ms: ẩn, về sau không mở', () => {
    const t = make();
    t.select(pick('bank'));
    advance(200);
    t.select(null);
    advance(5000);
    expect(events).toEqual(['hide']);
  });
  test('hơn 5 từ → icon, không hẹn giờ; đúng 5 từ → có hẹn giờ', () => {
    const t = make();
    t.select(pick('one two three four five six'));
    advance(5000);
    expect(events).toEqual(['icon:one two three four five six']);
    events.length = 0;
    t.select(pick('one two three four five', 99));
    advance(500);
    expect(events).toEqual(['open:one two three four five']);
  });
  test('chọn lại đúng vùng cũ không kéo dài thời gian chờ', () => {
    const t = make();
    t.select(pick('bank'));
    advance(400);
    t.select(pick('bank'));
    advance(100);
    expect(events).toEqual(['open:bank']);
  });
  test('đổi delayMs thì lần chọn sau dùng giá trị mới', () => {
    const t = make();
    t.select(pick('bank'));
    advance(500);
    settings = { ...settings, delayMs: 1200 };
    t.select(pick('river', 70));
    advance(1199);
    expect(events).toEqual(['open:bank']);
    advance(1);
    expect(events).toEqual(['open:bank', 'open:river']);
  });
  test('dispose huỷ hẹn giờ đang chờ', () => {
    const t = make();
    t.select(pick('bank'));
    t.dispose();
    advance(5000);
    expect(events).toEqual([]);
  });
});

test('văn bản không tra được (tiếng Việt, rỗng) → ẩn, không hẹn giờ', () => {
  settings = { ...DEFAULT_SETTINGS, mode: 'auto' };
  const t = make();
  t.select(pick('ngân hàng'));
  t.select(pick('   '));
  advance(5000);
  expect(events).toEqual(['hide', 'hide']);
});
