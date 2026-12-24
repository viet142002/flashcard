// RSS and Atom into the shape POST /ingest/articles takes. The article HTML is passed on as it is: the web client cleans it.
import { XMLParser } from 'fast-xml-parser';
import type { Feed } from './feeds.ts';

export interface Incoming {
  url: string; source: string; topic: string; title: string; author: string; summary: string;
  content_html: string; words: number; published_at: number;
}

const PER_FEED = 10;
const DOMAINS: Record<string, string> = {
  'global-voices': 'globalvoices.org', conversation: 'theconversation.com', pcgamer: 'pcgamer.com', espn: 'espn.com',
};

// Entities are decoded here, once: the parser's own decoder stops on large feeds and leaves numeric ones alone.
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
  if (e[0] !== '#') return NAMED[e] ?? all;
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

const parser = new XMLParser({
  ignoreAttributes: false, processEntities: false, parseTagValue: false, cdataPropName: '__cdata',
  isArray: (name) => name === 'item' || name === 'entry' || name === 'author' || name === 'link',
});

// Plain text is entity-escaped; CDATA is already literal.
function read(node: any): string {
  if (node === undefined || node === null) return '';
  if (Array.isArray(node)) return read(node[0]);
  if (typeof node !== 'object') return decode(String(node));
  if (node.__cdata !== undefined) return Array.isArray(node.__cdata) ? node.__cdata.join('') : String(node.__cdata);
  return read(node['#text']);
}

const plain = (html: string) => decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(p|div|br|li|h\d)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

function onDomain(url: string, source: string): boolean {
  try {
    const u = new URL(url);
    const domain = DOMAINS[source]!;
    return u.protocol === 'https:' && url.length <= 2048 && (u.hostname === domain || u.hostname.endsWith(`.${domain}`));
  } catch { return false; }
}

export function parseFeed(xml: string, feed: Feed): Incoming[] {
  const doc = parser.parse(xml);
  const atom = !!doc?.feed;
  const entries: any[] = (atom ? doc.feed.entry : doc?.rss?.channel?.item) ?? [];
  return entries.flatMap((e): Incoming[] => {
    const url = (atom ? String(e.link?.find((l: any) => (l['@_rel'] ?? 'alternate') === 'alternate')?.['@_href'] ?? '') : read(e.link)).trim();
    const title = plain(read(e.title)).slice(0, 300);
    const published_at = Date.parse(atom ? read(e.published ?? e.updated) : read(e.pubDate));
    const content = read(atom ? e.content : e['content:encoded']).trim();
    if (!title || !onDomain(url, feed.source) || !Number.isFinite(published_at) || content.length > 200_000) return [];
    const author = (atom ? (e.author ?? []).map((a: any) => read(a.name)).filter(Boolean).join(', ') : read(e['dc:creator'])).trim().slice(0, 200);
    return [{
      url, source: feed.source, topic: feed.topic, title, author,
      summary: plain(read(atom ? e.summary : e.description)).slice(0, 500),
      content_html: content, words: plain(content).split(' ').filter(Boolean).length, published_at,
    }];
  }).sort((a, b) => b.published_at - a.published_at).slice(0, PER_FEED);
}
