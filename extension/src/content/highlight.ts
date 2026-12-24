// FR-29: marks saved words with the CSS Custom Highlight API, which paints ranges and leaves the page's HTML alone.
import { h, icon } from '../dom';
import { buildMatcher, findMatches, type Match } from '../lib/match';
import type { SavedWord } from '../types';

const NAME = 'flashcard-saved';
const MAX_MARKS = 500;
const SLICE_MS = 8;
const RESCAN_MS = 1000;
const REST_MS = 300; // the mouse has to rest on a word
const LEAVE_MS = 250; // time to travel from the word to the box
const SKIP = 'script, style, noscript, textarea, input, select, code, pre, kbd, samp, [contenteditable]:not([contenteditable=false]), [data-flashcard-reader]';
const PAGE_CSS = `::highlight(${NAME}) { background-color: rgba(91, 122, 255, .16); text-decoration: underline 2px rgba(91, 122, 255, .9); }`;
const TIP_CSS = `
:host { all: initial; }
.tip { --bg: #fff; --fg: #1d1f2b; --muted: #636780; --fill: #eceef5; --accent: #3b5bdb;
  display: flex; align-items: center; gap: 10px; max-width: min(400px, calc(100vw - 16px)); box-sizing: border-box; padding: 8px 8px 8px 14px; border-radius: 12px;
  background: var(--bg); color: var(--fg); box-shadow: 0 6px 20px rgba(0,0,0,.24); font: 14px/1.4 system-ui, sans-serif; }
@media (prefers-color-scheme: dark) { .tip { --bg: #1d1f2b; --fg: #eceef7; --muted: #a0a4bd; --fill: #2a2c3b; --accent: #7c93ff; } }
.text { min-width: 0; overflow-wrap: anywhere; } b { font-weight: 600; } .meaning { color: var(--muted); margin-left: 8px; }
button { display: grid; place-items: center; flex: none; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 10px; background: none; color: var(--accent); cursor: pointer; }
button:hover { background: var(--fill); }
button.know { width: auto; padding: 0 10px; font: inherit; white-space: nowrap; }
a { color: var(--accent); text-decoration: none; } a:hover { text-decoration: underline; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
`;

type Hit = Match & { range: Range };
type Point = { x: number; y: number };
export interface Highlighting { stop(): void; owns(node: unknown): boolean }
export interface HighlightOptions {
  doc: Document;
  words: SavedWord[];
  webUrl: string;
  speak(text: string): void;
  onKnown(word: SavedWord): void; // FR-32
  busy(): boolean; // the lookup popup is open: nothing may cover it
  idle?(fn: (timeLeft: () => number) => void): void;
  onTip?(root: ShadowRoot): void; // tests only: the root is closed to the page
}

export const canHighlight = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

const whenIdle = (fn: (timeLeft: () => number) => void) => { requestIdleCallback((d) => fn(() => (d.didTimeout ? SLICE_MS : d.timeRemaining())), { timeout: 2000 }); };

const NOTICE_MS = 6000;
let dismiss: (() => void) | null = null;

// Lives outside the highlighter: changing the word list restarts it, and the Undo must survive that.
export function showNotice(doc: Document, text: string, action?: { label: string; run(): void }, onShow?: (root: ShadowRoot) => void): void {
  dismiss?.();
  const host = doc.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const box = h('div', { class: 'tip', role: 'status' }, h('div', { class: 'text' }, text));
  const close = () => { clearTimeout(timer); host.remove(); };
  const timer = setTimeout(close, NOTICE_MS);
  if (action) {
    const button = h('button', { class: 'know' }, action.label);
    button.addEventListener('click', () => { close(); action.run(); });
    box.append(button);
  }
  root.append(h('style', {}, TIP_CSS), box);
  Object.assign(host.style, { position: 'fixed', zIndex: '2147483646', right: '16px', bottom: '16px' });
  doc.documentElement.append(host);
  dismiss = close;
  onShow?.(root);
}

export function startHighlight(o: HighlightOptions): Highlighting {
  const { doc } = o;
  const matcher = buildMatcher(o.words);
  const marks = new Highlight();
  const hits = new Map<Text, Hit[]>(); // only nodes with a match; dropped again once they leave the page
  CSS.highlights.set(NAME, marks);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(PAGE_CSS);
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];

  let stopped = false;
  let working = false;
  const queue: Node[] = [];
  let walker: TreeWalker | null = null;

  const forget = (node: Text) => { hits.get(node)?.forEach((x) => marks.delete(x.range)); hits.delete(node); };

  function scanText(node: Text) {
    forget(node);
    const parent = node.parentElement;
    if (!parent || !node.isConnected || marks.size >= MAX_MARKS) return;
    const matches = findMatches(node.data, matcher);
    if (!matches.length || parent.closest(SKIP) || parent.closest('[lang]')?.getAttribute('lang')?.toLowerCase().startsWith('vi')) return;
    const found = matches.slice(0, MAX_MARKS - marks.size).map((m) => {
      const range = doc.createRange();
      range.setStart(node, m.start);
      range.setEnd(node, m.end);
      marks.add(range);
      return { ...m, range };
    });
    hits.set(node, found);
  }

  // Works through the page in short slices so scrolling and typing never wait for it.
  function work(timeLeft: () => number) {
    working = false;
    if (stopped) return;
    const until = performance.now() + SLICE_MS;
    do {
      const next = walker?.nextNode();
      if (next) { scanText(next as Text); continue; }
      walker = null;
      const root = queue.shift();
      if (!root) return;
      if (root.nodeType === Node.TEXT_NODE) scanText(root as Text);
      else walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    } while (marks.size < MAX_MARKS && performance.now() < until && timeLeft() > 1);
    if (marks.size >= MAX_MARKS) { queue.length = 0; walker = null; return; }
    schedule();
  }
  function schedule() { if (!working && !stopped) { working = true; (o.idle ?? whenIdle)(work); } }

  const changed = new Set<Node>();
  let rescan: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') changed.add(r.target);
      else r.addedNodes.forEach((n) => { if (n.nodeType === Node.TEXT_NODE || n.nodeType === Node.ELEMENT_NODE) changed.add(n); });
    }
    rescan ??= setTimeout(() => {
      rescan = undefined;
      for (const node of [...hits.keys()]) if (!node.isConnected) forget(node);
      for (const n of changed) if (n.isConnected) queue.push(n);
      changed.clear();
      schedule();
    }, RESCAN_MS);
  });
  observer.observe(doc.body, { childList: true, characterData: true, subtree: true });
  queue.push(doc.body);
  schedule();

  // Highlights get no mouse events, so the word is worked out from the pointer's position.
  let tip: { host: HTMLElement; hit: Hit } | null = null;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let leave: ReturnType<typeof setTimeout> | undefined;
  const covers = (hit: Hit, p: Point) => [...hit.range.getClientRects()].some((r) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom);

  function hitAt(p: Point): Hit | null {
    const pos = doc.caretPositionFromPoint?.(p.x, p.y);
    return hits.get(pos?.offsetNode as Text)?.find((x) => pos!.offset >= x.start && pos!.offset <= x.end && covers(x, p)) ?? null;
  }
  function hide() {
    clearTimeout(rest); clearTimeout(leave); leave = undefined;
    tip?.host.remove();
    tip = null;
  }
  function show(hit: Hit) {
    hide();
    const host = doc.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const listen = h('button', { 'data-role': 'listen', title: 'Nghe phát âm', 'aria-label': 'Nghe phát âm' }, icon('speaker'));
    listen.addEventListener('click', () => o.speak(hit.word.word));
    const know = h('button', { 'data-role': 'known', title: 'Đã thuộc: không tô và không ôn từ này nữa', 'aria-label': 'Đã thuộc' }, icon('check'));
    know.addEventListener('click', () => { hide(); o.onKnown(hit.word); });
    const name = o.webUrl
      ? h('a', { href: `${o.webUrl.replace(/\/+$/, '')}/#/cards/${encodeURIComponent(hit.word.id)}`, target: '_blank', rel: 'noreferrer', title: 'Mở thẻ' }, h('b', {}, hit.word.word))
      : h('b', {}, hit.word.word);
    const box = h('div', { class: 'tip', role: 'tooltip' }, h('div', { class: 'text' }, name, h('span', { class: 'meaning' }, hit.word.meaning)), listen, know);
    root.append(h('style', {}, TIP_CSS), box);
    Object.assign(host.style, { position: 'fixed', zIndex: '2147483646', left: '0', top: '0' });
    doc.documentElement.append(host);
    const word = hit.range.getClientRects()[0]!;
    const size = box.getBoundingClientRect();
    const view = doc.documentElement;
    host.style.left = `${Math.max(8, Math.min(word.left, view.clientWidth - size.width - 8))}px`;
    host.style.top = `${word.bottom + 6 + size.height <= view.clientHeight ? word.bottom + 6 : Math.max(8, word.top - 6 - size.height)}px`;
    tip = { host, hit };
    o.onTip?.(root);
  }

  const onMove = (e: MouseEvent) => {
    clearTimeout(rest);
    if (e.buttons || (!tip && !hits.size)) return;
    const p = { x: e.clientX, y: e.clientY };
    if (tip) {
      if (e.target === tip.host || covers(tip.hit, p)) { clearTimeout(leave); leave = undefined; return; }
      leave ??= setTimeout(hide, LEAVE_MS);
    }
    rest = setTimeout(() => {
      if (o.busy()) return;
      const hit = hitAt(p);
      if (hit && hit !== tip?.hit) show(hit);
    }, REST_MS);
  };
  const onDown = (e: Event) => { if (e.target !== tip?.host) hide(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
  doc.addEventListener('mousemove', onMove, { passive: true });
  doc.addEventListener('mousedown', onDown, true);
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('scroll', hide, { passive: true, capture: true });

  return {
    owns: (node) => !!tip && node === tip.host,
    stop() {
      stopped = true;
      hide();
      clearTimeout(rescan);
      observer.disconnect();
      CSS.highlights.delete(NAME);
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet);
      doc.removeEventListener('mousemove', onMove);
      doc.removeEventListener('mousedown', onDown, true);
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('scroll', hide, { capture: true });
    },
  };
}
