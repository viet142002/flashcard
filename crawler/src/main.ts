// FR-35: fetch every feed and push the articles to the API. Run by .github/workflows/articles.yml.
import { FEEDS } from './feeds.ts';
import { parseFeed, type Incoming } from './parse.ts';

const BATCH = 10;
const BATCH_CHARS = 500_000; // a free Worker has 10 ms of CPU to read the request
const TIMEOUT_MS = 20_000;
const RETRY_MS = 5_000;

async function readFeeds(doFetch: typeof fetch, retryMs = RETRY_MS): Promise<{ articles: Incoming[]; failed: string[] }> {
  const articles: Incoming[] = [];
  const failed: string[] = [];
  for (const feed of FEEDS) {
    try {
      const get = () => doFetch(feed.url, { headers: { 'User-Agent': 'flashcard-crawler' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      // A dropped connection often works a moment later; an HTTP answer is not asked for twice.
      const res = await get().catch(() => new Promise((done) => setTimeout(done, retryMs)).then(get));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      const found = parseFeed(body, feed);
      // A site may answer a data centre differently from a home connection: say what came, so the log is enough to tell.
      if (!found.length) {
        const from = Math.max(0, body.search(/<(item|entry)\b/));
        throw new Error(`không đọc được bài nào (HTTP ${res.status}, ${res.headers.get('content-type')}, ${body.length} ký tự): ${body.slice(from, from + 600).replace(/\s+/g, ' ')}`);
      }
      console.log(`${feed.url}: ${found.length} bài`);
      articles.push(...found);
    } catch (e) {
      const cause = e instanceof Error && e.cause instanceof Error ? ` (${e.cause.message})` : '';
      console.error(`${feed.url}: ${e instanceof Error ? e.message : 'lỗi'}${cause}`);
      failed.push(feed.url);
    }
  }
  return { articles, failed };
}

function batches(articles: Incoming[]): Incoming[][] {
  const out: Incoming[][] = [];
  let size = 0;
  for (const a of articles) {
    const length = JSON.stringify(a).length + 1;
    const last = out.at(-1);
    if (last && last.length < BATCH && size + length + 20 <= BATCH_CHARS) { last.push(a); size += length; }
    else { out.push([a]); size = length; }
  }
  return out;
}

export async function run(o: { apiBase: string; key: string; fetch: typeof fetch; retryMs?: number }): Promise<{ sent: number; failed: string[] }> {
  const { articles, failed } = await readFeeds(o.fetch, o.retryMs);
  let sent = 0;
  for (const batch of batches(articles)) {
    const res = await o.fetch(`${o.apiBase.replace(/\/+$/, '')}/ingest/articles`, {
      method: 'POST', body: JSON.stringify({ articles: batch }), signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${o.key}` },
    });
    if (!res.ok) throw new Error(`API trả ${res.status}`);
    sent += batch.length;
  }
  return { sent, failed };
}

if (process.argv[1] === import.meta.filename) {
  const { API_BASE, INGEST_KEY, DRY_RUN } = process.env;
  if (DRY_RUN) {
    const { articles, failed } = await readFeeds(fetch);
    console.log(`Tổng ${articles.length} bài, ${failed.length} feed lỗi (không gửi đi).`);
  } else if (!API_BASE || !INGEST_KEY) {
    console.error('Thiếu API_BASE hoặc INGEST_KEY.');
    process.exitCode = 1;
  } else {
    const { sent, failed } = await run({ apiBase: API_BASE, key: INGEST_KEY, fetch });
    console.log(`Đã gửi ${sent} bài.`);
    if (failed.length) process.exitCode = 1;
  }
}
