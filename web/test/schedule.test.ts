import { describe, expect, test } from 'vitest';
import { schedule, type Rating } from '../src/lib/schedule';
import type { ReviewState } from '../src/types';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 10, 9);
const fresh = (over: Partial<ReviewState> = {}): ReviewState => ({
  card_id: 'c', state: 0, due_at: NOW, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 1, seq: 7, ...over,
});
const valid = (s: ReviewState, now: number) => {
  for (const v of [s.state, s.due_at, s.last_review_at!, s.stability, s.difficulty, s.reps, s.lapses, s.updated_at]) expect(Number.isFinite(v)).toBe(true);
  expect(Number.isInteger(s.due_at)).toBe(true);
  expect(Number.isInteger(s.updated_at)).toBe(true);
  expect(s.due_at).toBeGreaterThan(now);
};

describe('schedule', () => {
  test.each([1, 2, 3, 4] as Rating[])('thẻ mới, điểm %i: hợp lệ', (r) => {
    const next = schedule(fresh(), r, NOW);
    valid(next, NOW);
    expect(next).toMatchObject({ card_id: 'c', seq: 7, reps: 1, last_review_at: NOW });
  });
  test('dễ hơn thì lâu hơn; quên cũng cách ít nhất 1 ngày', () => {
    const due = ([1, 2, 3, 4] as Rating[]).map((r) => schedule(fresh(), r, NOW).due_at);
    expect(due[3]).toBeGreaterThan(due[2]);
    expect(due[2]).toBeGreaterThanOrEqual(due[1]);
    expect(due[1]).toBeGreaterThanOrEqual(due[0]);
    expect(due[0] - NOW).toBeGreaterThanOrEqual(DAY);
  });
  test('ôn đúng hạn liên tiếp với điểm Được: khoảng cách dài dần', () => {
    let s = schedule(fresh(), 3, NOW);
    let gap = s.due_at - NOW;
    for (let i = 0; i < 4; i++) {
      const at = s.due_at;
      s = schedule(s, 3, at);
      expect(s.due_at - at).toBeGreaterThan(gap);
      gap = s.due_at - at;
    }
  });
  test('quên một thẻ đã ôn: lapses tăng, khoảng cách ngắn lại', () => {
    let s = schedule(fresh(), 3, NOW);
    s = schedule(s, 3, s.due_at);
    const gap = s.due_at - s.last_review_at!;
    const lapsed = schedule(s, 1, s.due_at);
    expect(lapsed.lapses).toBe(s.lapses + 1);
    expect(lapsed.due_at - lapsed.last_review_at!).toBeLessThan(gap);
  });
  test('đồng hồ máy lùi so với lần ôn trước: không lỗi, hạn vẫn ở tương lai', () => {
    const s = schedule(fresh(), 3, NOW);
    const back = schedule(s, 3, NOW - 3 * DAY);
    valid(back, NOW - 3 * DAY);
    expect(back.last_review_at).toBe(NOW);
  });
  test('dòng thiếu số liệu (đã ôn nhưng stability 0): kết quả hợp lệ, giữ số lần ôn', () => {
    const next = schedule(fresh({ reps: 3, lapses: 1, state: 2, last_review_at: NOW - DAY }), 3, NOW);
    valid(next, NOW);
    expect(next).toMatchObject({ reps: 4, lapses: 1 });
  });
  test('không sửa đối tượng đầu vào', () => {
    const input = fresh();
    const copy = { ...input };
    schedule(input, 3, NOW);
    expect(input).toEqual(copy);
  });
});
