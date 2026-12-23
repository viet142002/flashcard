import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/lib/settings';

test('mặc định khi dữ liệu lạ', () => {
  expect(DEFAULT_SETTINGS).toEqual({ mode: 'click', delayMs: 500, defaultDeckId: null, disabledHosts: [], voiceURI: '', rate: 1, highlight: true });
  expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  expect(normalizeSettings('x')).toEqual(DEFAULT_SETTINGS);
  expect(normalizeSettings({ mode: 'x' }).mode).toBe('click');
});
test('tô từ đã lưu: bật mặc định, chỉ tắt khi người dùng tắt', () => {
  expect(normalizeSettings({}).highlight).toBe(true);
  expect(normalizeSettings({ highlight: false }).highlight).toBe(false);
});
test('kẹp delayMs trong 200–2000', () => {
  expect(normalizeSettings({ delayMs: 50 }).delayMs).toBe(200);
  expect(normalizeSettings({ delayMs: 5000 }).delayMs).toBe(2000);
  expect(normalizeSettings({ delayMs: 'abc' }).delayMs).toBe(500);
  expect(normalizeSettings({ delayMs: 700.6 }).delayMs).toBe(701);
});
test('giọng đọc phải là chuỗi; tốc độ kẹp trong 0,5–1,5', () => {
  expect(normalizeSettings({ voiceURI: 3, rate: 9 })).toMatchObject({ voiceURI: '', rate: 1.5 });
  expect(normalizeSettings({ voiceURI: 'v1', rate: 0.1 })).toMatchObject({ voiceURI: 'v1', rate: 0.5 });
});
test('host viết thường, bỏ trùng và rỗng; deck id phải là chuỗi', () => {
  expect(normalizeSettings({ disabledHosts: ['A.com', 'a.com', ' ', 3, 'b.org'] }).disabledHosts).toEqual(['a.com', 'b.org']);
  expect(normalizeSettings({ defaultDeckId: 5 }).defaultDeckId).toBeNull();
  expect(normalizeSettings({ defaultDeckId: 'd1', mode: 'auto' })).toMatchObject({ defaultDeckId: 'd1', mode: 'auto' });
});
