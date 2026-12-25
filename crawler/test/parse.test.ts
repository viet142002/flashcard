import { expect, test } from 'vitest';
import { FEEDS } from '../src/feeds.ts';
import { parseFeed } from '../src/parse.ts';

const gv = { url: 'https://globalvoices.org/-/topics/technology/feed/', source: 'global-voices', topic: 'tech' };
const tc = { url: 'https://theconversation.com/us/technology/articles.atom', source: 'conversation', topic: 'tech' };

const rssItem = (o: { link?: string; date?: string; body?: string; title?: string } = {}) => `<item>
  <title>${o.title ?? 'A &amp; B'}</title><link>${o.link ?? 'https://globalvoices.org/2026/12/23/a/'}</link>
  <pubDate>${o.date ?? 'Wed, 23 Dec 2026 08:00:00 +0000'}</pubDate><dc:creator><![CDATA[Ann Lee]]></dc:creator>
  <description><![CDATA[<p>Short <em>teaser</em>&#8230;</p>]]></description>
  ${o.body === '' ? '' : `<content:encoded><![CDATA[${o.body ?? '<p>One two <b>three</b></p>'}]]></content:encoded>`}
</item>`;
const rss = (...items: string[]) => `<?xml version="1.0"?><rss version="2.0"><channel><title>c</title>${items.join('')}</channel></rss>`;

test('21 feed, mỗi URL một lần', () => {
  expect(FEEDS).toHaveLength(21);
  expect(new Set(FEEDS.map((f) => f.url)).size).toBe(21);
});

test('RSS: đọc CDATA, dc:creator, pubDate; chữ thuần cho title và summary', () => {
  expect(parseFeed(rss(rssItem()), gv)).toEqual([{
    url: 'https://globalvoices.org/2026/12/23/a/', source: 'global-voices', topic: 'tech', title: 'A & B', author: 'Ann Lee',
    summary: 'Short teaser…', content_html: '<p>One two <b>three</b></p>', words: 3, published_at: Date.UTC(2026, 11, 23, 8), image_url: '',
  }]);
});

test('Atom: giải mã HTML, nhiều tác giả, link alternate', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
    <title>T</title><published>2026-12-23T19:12:39Z</published>
    <link rel="related" href="https://theconversation.com/other"/><link rel="alternate" type="text/html" href="https://theconversation.com/t-1"/>
    <author><name>A</name></author><author><name>B</name></author>
    <summary type="text">Sum</summary><content type="html">&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;</content>
  </entry></feed>`;
  expect(parseFeed(xml, tc)).toMatchObject([{ url: 'https://theconversation.com/t-1', author: 'A, B', summary: 'Sum', content_html: '<p>Hi &amp; bye</p>', words: 3, published_at: Date.UTC(2026, 11, 23, 19, 12, 39) }]);
});

test('mục hỏng bị bỏ, mục tốt vẫn còn; lấy tối đa 10 mục mới nhất', () => {
  const bad = [rssItem({ link: '' }), rssItem({ link: 'http://globalvoices.org/x' }), rssItem({ link: 'https://evil.io/x' }),
    rssItem({ date: 'soon' }), rssItem({ body: 'x'.repeat(200_001) }), rssItem({ title: '' })];
  expect(parseFeed(rss(...bad, rssItem()), gv)).toHaveLength(1);
  const many = Array.from({ length: 12 }, (_, i) => rssItem({ link: `https://globalvoices.org/${i}`, date: new Date(Date.UTC(2026, 11, i + 1)).toUTCString() }));
  const got = parseFeed(rss(...many), gv);
  expect(got).toHaveLength(10);
  expect(got[0]!.url).toBe('https://globalvoices.org/11');
});

test('không có toàn văn → content_html rỗng, words 0; summary cắt 500', () => {
  const long = rssItem({ body: '' }).replace('Short <em>teaser</em>', 'w'.repeat(600));
  const [a] = parseFeed(rss(long), gv);
  expect(a).toMatchObject({ content_html: '', words: 0 });
  expect(a!.summary).toHaveLength(500);
});

test('ảnh: media:content, enclosure ảnh, img trong bài; bỏ http và ảnh đếm lượt xem', () => {
  const image = (extra: string, body?: string) => parseFeed(rss(rssItem({ body }).replace('</item>', `${extra}</item>`)), gv)[0]!.image_url;
  expect(image('<media:content url="https://x.io/a.jpg?a=1&amp;b=2" medium="image"/>')).toBe('https://x.io/a.jpg?a=1&b=2');
  expect(image('<enclosure url="https://x.io/a.mp3" type="audio/mpeg"/><enclosure url="https://x.io/e.jpg" type="image/jpeg"/>')).toBe('https://x.io/e.jpg');
  expect(image('', '<img src="http://x.io/h.jpg"><img src="https://counter.theconversation.com/content/1/count.gif"><img alt="x" src="https://x.io/b.jpg">')).toBe('https://x.io/b.jpg');
});

test('BBC: chỉ tóm tắt, ảnh lớn hơn, bỏ query trong link', () => {
  const item = rssItem({ link: 'https://www.bbc.co.uk/news/articles/abc?at_medium=RSS', body: '' })
    .replace('</item>', '<media:thumbnail width="240" height="135" url="https://ichef.bbci.co.uk/ace/standard/240/x.jpg"/></item>');
  expect(parseFeed(rss(item), { url: 'u', source: 'bbc', topic: 'tech' })).toMatchObject([{
    url: 'https://www.bbc.co.uk/news/articles/abc', words: 0, image_url: 'https://ichef.bbci.co.uk/ace/standard/800/x.jpg',
  }]);
});

test('không phải XML → rỗng', () => {
  expect(parseFeed('<html>Access denied</html>', gv)).toEqual([]);
});
