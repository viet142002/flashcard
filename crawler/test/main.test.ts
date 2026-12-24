import { expect, test, vi } from 'vitest';
import { FEEDS } from '../src/feeds.ts';
import { run } from '../src/main.ts';

const rss = (link: string, n = 1, size = 10) => `<rss version="2.0"><channel>${Array.from({ length: n }, (_, i) =>
  `<item><title>t</title><link>${link}${i}</link><pubDate>Wed, 23 Dec 2026 08:00:00 +0000</pubDate><content:encoded><![CDATA[${'x'.repeat(size)}]]></content:encoded></item>`).join('')}</channel></rss>`;
const pcgamer = FEEDS.find((f) => f.source === 'pcgamer')!.url;
const espn = FEEDS.find((f) => f.source === 'espn')!.url;

function fake(feeds: Record<string, string>, apiStatus = 200) {
  const posts: { headers: Record<string, string>; articles: unknown[]; size: number }[] = [];
  const fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push({ headers: init.headers as Record<string, string>, articles: JSON.parse(init.body as string).articles, size: (init.body as string).length });
      return new Response(JSON.stringify({ added: 1 }), { status: apiStatus });
    }
    const body = feeds[String(url)];
    return body === undefined ? new Response('no', { status: 403 }) : new Response(body);
  }) as unknown as typeof globalThis.fetch;
  return { posts, fetch };
}

test('một feed lỗi vẫn gửi feed khác; feed lỗi nằm trong failed; kèm Bearer', async () => {
  const f = fake({ [pcgamer]: rss('https://www.pcgamer.com/', 2) });
  const out = await run({ apiBase: 'https://api', key: 'k', fetch: f.fetch });
  expect(out.sent).toBe(2);
  expect(out.failed).toHaveLength(FEEDS.length - 1);
  expect(f.posts[0]!.headers.Authorization).toBe('Bearer k');
  expect(f.fetch).toHaveBeenCalledWith('https://api/ingest/articles', expect.anything());
});

test('lô tối đa 10 bài và không quá 500000 ký tự', async () => {
  const f = fake({ [pcgamer]: rss('https://www.pcgamer.com/', 10), [espn]: rss('https://www.espn.com/', 10, 150_000) });
  const out = await run({ apiBase: 'https://api', key: 'k', fetch: f.fetch });
  expect(out.sent).toBe(20);
  expect(f.posts.every((p) => p.articles.length <= 10 && p.size <= 500_000)).toBe(true);
});

test('feed không có bài nào cũng tính là lỗi; API từ chối thì báo lỗi', async () => {
  const empty = fake({ [pcgamer]: '<html>denied</html>' });
  expect((await run({ apiBase: 'https://api', key: 'k', fetch: empty.fetch })).failed).toContain(pcgamer);
  const refused = fake({ [pcgamer]: rss('https://www.pcgamer.com/') }, 401);
  await expect(run({ apiBase: 'https://api', key: 'k', fetch: refused.fetch })).rejects.toThrow('401');
});

test('không đọc được bài nào thì log cho biết nhận được gì', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const page = `<rss><channel><item><title>t</title><link>https://elsewhere.example/x</link></item></channel></rss>`;
  await run({ apiBase: 'https://api', key: 'k', fetch: fake({ [espn]: page }).fetch });
  const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith(espn))!;
  expect(line).toContain('HTTP 200');
  expect(line).toContain(`${page.length} ký tự`);
  expect(line).toContain('https://elsewhere.example/x');
  log.mockRestore();
});
