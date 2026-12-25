import { beforeEach, describe, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps } from '../src/types';

const NOW = Date.UTC(2026, 11, 24);
const DAY = 86_400_000;
let n = 0;
const app = createApp({ verifyGoogle: async () => null, runModel: async () => '', now: () => NOW, uuid: () => `art-${++n}` } satisfies Deps);

const item = (over: Record<string, unknown> = {}) => ({
  url: 'https://theconversation.com/a-1', source: 'conversation', topic: 'tech', title: 'Title', author: 'Ann', summary: 'Sum',
  content_html: '<p>Hello</p>', words: 1, published_at: NOW - DAY, ...over,
});
const ingest = (articles: unknown, key: string | null = 'k', e: typeof env = env) => app.request('/ingest/articles', {
  method: 'POST', body: JSON.stringify({ articles }),
  headers: { 'Content-Type': 'application/json', ...(key === null ? {} : { Authorization: `Bearer ${key}` }) },
}, e);
const get = async (path: string, auth = true) => app.request(path, {
  headers: auth ? { Authorization: `Bearer ${await signSession('u1', env.SESSION_SECRET, NOW)}` } : {},
}, env);
const list = async (path = '/articles') => (await (await get(path)).json<{ articles: Record<string, unknown>[] }>()).articles;
const count = async () => (await env.DB.prepare('SELECT COUNT(*) n FROM articles').first<{ n: number }>())!.n;

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM articles'), env.DB.prepare('DELETE FROM users'),
    env.DB.prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES ('u1', 'u1', 'u1@x.com', 0)")]);
});

describe('POST /ingest/articles', () => {
  test('thiếu INGEST_KEY trên Worker → 404; sai hoặc thiếu Bearer → 401; phiên người dùng không dùng được', async () => {
    expect((await ingest([item()], 'k', { ...env, INGEST_KEY: undefined })).status).toBe(404);
    expect((await ingest([item()], 'sai')).status).toBe(401);
    expect((await ingest([item()], null)).status).toBe(401);
    expect((await ingest([item()], await signSession('u1', env.SESSION_SECRET, NOW))).status).toBe(401);
    expect(await count()).toBe(0);
  });
  test('chèn đúng; đẩy lại và cùng url ở chủ đề khác thì không thêm', async () => {
    expect(await (await ingest([item()])).json()).toEqual({ added: 1 });
    expect(await (await ingest([item(), item({ topic: 'health' })])).json()).toEqual({ added: 0 });
    expect(await count()).toBe(1);
  });
  test('ảnh: chỉ nhận https; bài đã có được bù ảnh một lần, không bị đổi', async () => {
    await ingest([item({ image_url: 'http://x.io/a.jpg' })]);
    expect((await list())[0]!.image_url).toBe('');
    await ingest([item({ title: 'Khác', image_url: 'https://x.io/a.jpg' })]);
    await ingest([item({ image_url: 'https://x.io/b.jpg' })]);
    expect((await list())[0]).toMatchObject({ title: 'Title', image_url: 'https://x.io/a.jpg' });
  });
  test('BBC: nhận bbc.co.uk và bbc.com', async () => {
    const bbc = (url: string) => item({ url, source: 'bbc' });
    expect(await (await ingest([bbc('https://www.bbc.co.uk/news/1'), bbc('https://www.bbc.com/news/2'), bbc('https://bbc.com.evil.io/3')])).json()).toEqual({ added: 2 });
  });
  test('bỏ mục xấu, mục tốt trong lô vẫn vào', async () => {
    const bad = [
      { url: 'http://theconversation.com/x' }, { url: 'javascript:alert(1)' }, { url: '/relative' },
      { url: 'https://espn.com.evil.io/x', source: 'espn' }, { url: 'https://evilespn.com/x', source: 'espn' },
      { url: 'https://theconversation.com/y', source: 'espn' }, { source: 'nope' }, { topic: 'nope' },
      { title: '' }, { title: 'x'.repeat(301) }, { author: 'x'.repeat(201) }, { summary: 'x'.repeat(501) },
      { content_html: 'x'.repeat(200_001) }, { published_at: 'hôm qua' }, { words: -1 },
    ].map((o, i) => item({ url: `https://theconversation.com/bad-${i}`, ...o }));
    for (let i = 0; i < bad.length; i += 9) expect(await (await ingest([item({ url: `https://www.espn.com/ok-${i}`, source: 'espn', topic: 'sports' }), ...bad.slice(i, i + 9)])).json()).toEqual({ added: 1 });
    expect(await count()).toBe(2);
  });
  test('11 mục hoặc không phải mảng → 400', async () => {
    expect((await ingest(Array.from({ length: 11 }, (_, i) => item({ url: `https://theconversation.com/${i}` })))).status).toBe(400);
    expect((await ingest('x')).status).toBe(400);
  });
  test('xoá bài cũ hơn ARTICLE_DAYS và không chèn bài cũ', async () => {
    await env.DB.prepare("INSERT INTO articles (id, url, source, topic, title, author, summary, content_html, words, published_at, fetched_at) VALUES ('old', 'https://theconversation.com/old', 'conversation', 'tech', 't', '', '', '', 0, ?, ?)")
      .bind(NOW - 15 * DAY, NOW - 15 * DAY).run();
    expect(await (await ingest([item({ url: 'https://theconversation.com/stale', published_at: NOW - 15 * DAY }), item()])).json()).toEqual({ added: 1 });
    expect((await list()).map((a) => a.url)).toEqual(['https://theconversation.com/a-1']);
  });
});

describe('GET /articles', () => {
  beforeEach(async () => {
    await ingest([item({ url: 'https://theconversation.com/1', published_at: NOW - 3 * DAY }),
      item({ url: 'https://theconversation.com/2', topic: 'health', published_at: NOW - 2 * DAY }),
      item({ url: 'https://theconversation.com/3', published_at: NOW - DAY })]);
  });
  test('chưa đăng nhập → 401', async () => {
    expect((await get('/articles', false)).status).toBe(401);
    expect((await get('/articles/x', false)).status).toBe(401);
  });
  test('mới nhất trước, lọc topic, before; không kèm nội dung', async () => {
    const all = await list();
    expect(all.map((a) => a.published_at)).toEqual([NOW - DAY, NOW - 2 * DAY, NOW - 3 * DAY]);
    expect(all[0]).not.toHaveProperty('content_html');
    expect((await list('/articles?topic=health')).map((a) => a.url)).toEqual(['https://theconversation.com/2']);
    expect((await list(`/articles?before=${NOW - 2 * DAY}`)).map((a) => a.url)).toEqual(['https://theconversation.com/1']);
    expect((await list(`/articles?topic=tech&before=${NOW - DAY}`)).length).toBe(1);
  });
  test('bài cùng giờ đăng không bị mất khi sang trang', async () => {
    const same = Array.from({ length: 10 }, (_, i) => item({ url: `https://theconversation.com/s-${i}`, published_at: NOW - 4 * DAY }));
    for (let i = 0; i < 4; i++) await ingest(same.map((a) => ({ ...a, url: `${a.url}-${i}` })));
    const seen: unknown[] = [];
    let cursor = '';
    for (let page = 0; page < 3; page++) {
      const rows = await list(`/articles${cursor}`);
      if (!rows.length) break;
      seen.push(...rows.map((r) => r.id));
      cursor = `?before=${rows.at(-1)!.published_at}&beforeId=${rows.at(-1)!.id}`;
    }
    expect(new Set(seen).size).toBe(43);
    expect(seen).toHaveLength(43);
  });
  test('bài chỉ có tóm tắt không nằm trong "Tất cả", chỉ trong chủ đề của nó', async () => {
    await ingest([item({ url: 'https://www.espn.com/s', source: 'espn', topic: 'sports', content_html: '', words: 0, published_at: NOW })]);
    expect((await list()).map((a) => a.url)).not.toContain('https://www.espn.com/s');
    expect((await list('/articles?topic=sports')).map((a) => a.url)).toEqual(['https://www.espn.com/s']);
  });
  test('một bài đầy đủ; id lạ → 404', async () => {
    const id = (await list())[0]!.id;
    expect(await (await get(`/articles/${id}`)).json()).toMatchObject({ id, content_html: '<p>Hello</p>', author: 'Ann' });
    const missing = await get('/articles/khong-co');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'not_found' });
  });
});
