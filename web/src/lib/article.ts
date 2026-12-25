// FR-35: names shown for articles, and the cleaning of feed HTML. Feed content is untrusted: it is rebuilt
// from a short list of tags as React elements, never written into the page as HTML.

export const TOPICS: [string, string][] = [
  ['politics', 'Chính trị'], ['finance', 'Tài chính'], ['tech', 'Công nghệ và khoa học'], ['environment', 'Môi trường'],
  ['health', 'Sức khoẻ'], ['education', 'Giáo dục'], ['culture', 'Văn hoá'], ['games', 'Game'], ['sports', 'Thể thao'],
];

export const SOURCES: Record<string, { name: string; license?: { name: string; url: string } }> = {
  'global-voices': { name: 'Global Voices', license: { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' } },
  conversation: { name: 'The Conversation', license: { name: 'CC BY-ND 4.0', url: 'https://creativecommons.org/licenses/by-nd/4.0/' } },
  pcgamer: { name: 'PC Gamer' },
  espn: { name: 'ESPN' },
  bbc: { name: 'BBC News' },
};

export const readingMinutes = (words: number) => Math.ceil(words / 200);
export const day = (ms: number) => new Date(ms).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

export type Tag = 'p' | 'h2' | 'h3' | 'ul' | 'ol' | 'li' | 'blockquote' | 'figcaption' | 'a' | 'em' | 'strong' | 'br';
export type Node = string | { tag: Tag; href?: string; children: Node[] };

const KEEP: Record<string, Tag> = {
  p: 'p', h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3', ul: 'ul', ol: 'ol', li: 'li',
  blockquote: 'blockquote', figcaption: 'figcaption', a: 'a', em: 'em', i: 'em', strong: 'strong', b: 'strong', br: 'br',
};
// Dropped with everything inside; any other unknown tag keeps its text.
const DROP = new Set(['script', 'style', 'iframe', 'img', 'noscript', 'template', 'svg', 'video', 'audio', 'object', 'embed', 'form', 'button', 'input', 'select', 'textarea']);

const absolute = (href: string | null) => (href && /^https?:\/\//i.test(href) ? href : undefined);

function walk(from: globalThis.Node): Node[] {
  return [...from.childNodes].flatMap((n): Node[] => {
    if (n.nodeType === 3) return n.textContent ? [n.textContent] : [];
    if (n.nodeType !== 1) return [];
    const el = n as Element;
    const name = el.tagName.toLowerCase();
    if (DROP.has(name)) return [];
    const tag = KEEP[name];
    const children = walk(el);
    if (!tag) return children;
    if (tag !== 'a') return [{ tag, children }];
    const href = absolute(el.getAttribute('href'));
    return href ? [{ tag, href, children }] : children;
  });
}

// DOMParser builds an inert document: nothing in it runs or loads.
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

export const toNodes = (html: string): Node[] => walk(parse(html).body);

// The Conversation asks republishers to keep its view counter.
const PIXEL = /^https:\/\/counter\.theconversation\.com\/content\/\d+\/count\.gif/;
export const pixelUrl = (html: string): string | null =>
  [...parse(html).querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '').find((s) => PIXEL.test(s)) ?? null;

export const textOf = (n: Node): string => (typeof n === 'string' ? n : n.tag === 'br' ? ' ' : n.children.map(textOf).join(''));
