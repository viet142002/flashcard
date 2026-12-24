// FR-35: the crawler pushes articles in with its own key; signed-in members read them.
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import type { Deps } from './types';

const DOMAINS: Record<string, string> = {
  'global-voices': 'globalvoices.org', conversation: 'theconversation.com', pcgamer: 'pcgamer.com', espn: 'espn.com',
};
const TOPICS = ['politics', 'finance', 'tech', 'environment', 'health', 'education', 'culture', 'games', 'sports'];
const MAX_BATCH = 10;
const DEFAULT_DAYS = 14;
const PAGE = 30;
const LIST = 'id, url, source, topic, title, author, summary, words, published_at';

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const count = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

// The url is shown as a link and keeps the source honest: https, on the source's own domain.
function onDomain(url: unknown, source: unknown): boolean {
  if (!text(url, 2048) || typeof source !== 'string' || !Object.hasOwn(DOMAINS, source)) return false;
  try {
    const u = new URL(url);
    const domain = DOMAINS[source]!;
    return u.protocol === 'https:' && (u.hostname === domain || u.hostname.endsWith(`.${domain}`));
  } catch { return false; }
}

const sha256 = (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));

export const ingestHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  if (!c.env.INGEST_KEY) return c.json({ error: 'not_found' }, 404);
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
  if (!crypto.subtle.timingSafeEqual(await sha256(token), await sha256(c.env.INGEST_KEY))) return c.json({ error: 'unauthorized' }, 401);
  const body = await c.req.json<{ articles?: unknown }>().catch(() => ({} as { articles?: unknown }));
  if (!Array.isArray(body.articles) || body.articles.length > MAX_BATCH) return c.json({ error: 'bad_request' }, 400);

  const now = deps.now();
  const oldest = now - (Number(c.env.ARTICLE_DAYS) || DEFAULT_DAYS) * 86_400_000;
  const insert = c.env.DB.prepare(`INSERT OR IGNORE INTO articles (id, url, source, topic, title, author, summary, content_html, words, published_at, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  // A bad item is left out on its own; it must not cost the rest of the batch.
  const rows = (body.articles as Record<string, unknown>[]).flatMap((a) => {
    const { url, source, topic, title, author, summary, content_html, words, published_at } = a ?? {};
    const ok = onDomain(url, source) && TOPICS.includes(topic as string) && text(title, 300) && title.length > 0
      && text(author, 200) && text(summary, 500) && text(content_html, 200_000) && count(words) && count(published_at) && published_at >= oldest;
    return ok ? [insert.bind(deps.uuid(), url, source, topic, title, author, summary, content_html, words, published_at, now)] : [];
  });
  const results = await c.env.DB.batch([c.env.DB.prepare('DELETE FROM articles WHERE published_at < ?').bind(oldest), ...rows]);
  return c.json({ added: results.slice(1).reduce((n, r) => n + (r.meta.changes ? 1 : 0), 0) });
};

export const listArticlesHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const topic = c.req.query('topic');
  const before = Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER;
  // Feeds reuse timestamps, so the cursor is (time, id): the rest of a tied group is not skipped.
  const beforeId = c.req.query('beforeId') ?? '';
  // "All" is for reading practice: summary-only items (ESPN) would crowd it out, so they show under their own topic.
  const where = `${topic ? 'topic = ?3' : 'words > 0'} AND (published_at, id) < (?1, ?2)`;
  const { results } = await c.env.DB.prepare(`SELECT ${LIST} FROM articles WHERE ${where} ORDER BY published_at DESC, id DESC LIMIT ${PAGE}`)
    .bind(before, beforeId, ...(topic ? [topic] : [])).all();
  return c.json({ articles: results });
};

export const getArticleHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const article = await c.env.DB.prepare(`SELECT ${LIST}, content_html FROM articles WHERE id = ?`).bind(c.req.param('id')).first();
  return article ? c.json(article) : c.json({ error: 'not_found' }, 404);
};
