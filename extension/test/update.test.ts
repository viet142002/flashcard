import { describe, expect, test, vi } from 'vitest';
import { availableUpdate } from '../src/lib/update';

const memory = () => { const data: Record<string, unknown> = {}; return { get: async (k: string) => data[k], set: async (o: Record<string, unknown>) => { Object.assign(data, o); } }; };
const github = (tag: string) => vi.fn(async () => new Response(JSON.stringify({ tag_name: tag })));

describe('bản extension mới', () => {
  test('tag cao hơn thì trả số bản; bằng hoặc thấp hơn thì không', async () => {
    for (const [tag, expected] of [['v0.2.0', '0.2.0'], ['v0.10.0', '0.10.0'], ['v0.1.0', ''], ['v0.0.9', ''], ['rác', '']]) {
      expect(await availableUpdate({ current: '0.1.0', storage: memory(), fetch: github(tag!), now: 0 }), tag).toBe(expected);
    }
  });
  test('mỗi ngày hỏi GitHub một lần', async () => {
    const storage = memory();
    const fetch = github('v0.2.0');
    await availableUpdate({ current: '0.1.0', storage, fetch, now: 1000 });
    expect(await availableUpdate({ current: '0.1.0', storage, fetch, now: 1000 + 3_600_000 })).toBe('0.2.0');
    expect(fetch).toHaveBeenCalledTimes(1);
    await availableUpdate({ current: '0.1.0', storage, fetch, now: 1000 + 25 * 3_600_000 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  test('hỏi lỗi cũng tính là đã hỏi trong ngày, vẫn giữ bản đã biết', async () => {
    const storage = memory();
    await availableUpdate({ current: '0.1.0', storage, fetch: github('v0.2.0'), now: 0 });
    const down = vi.fn(async () => { throw new TypeError('offline'); });
    expect(await availableUpdate({ current: '0.1.0', storage, fetch: down, now: 25 * 3_600_000 })).toBe('0.2.0');
    expect(await availableUpdate({ current: '0.1.0', storage, fetch: down, now: 26 * 3_600_000 })).toBe('0.2.0');
    expect(down).toHaveBeenCalledTimes(1);
  });
  test('mất mạng hoặc GitHub lỗi thì im lặng', async () => {
    const down = vi.fn(async () => { throw new TypeError('offline'); });
    expect(await availableUpdate({ current: '0.1.0', storage: memory(), fetch: down, now: 0 })).toBe('');
    expect(await availableUpdate({ current: '0.1.0', storage: memory(), fetch: vi.fn(async () => new Response('x', { status: 403 })), now: 0 })).toBe('');
  });
});
