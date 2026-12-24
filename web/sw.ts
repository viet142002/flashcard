import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// The service worker keeps only the app shell (FR-21). Data lives in IndexedDB; the API is never cached.
export const swSource = (files: string[], version: string): string => `
const CACHE = ${JSON.stringify(`shell-${version}`)};
const FILES = ${JSON.stringify(files)};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/about')) return; // a page of its own, not the app: the saved shell must not stand in for it
  // Pages: network first so a new release shows at once; the saved shell when there is no network or it hangs.
  if (request.mode === 'navigate') {
    const page = fetch(request);
    const saved = () => caches.match('/', { ignoreVary: true });
    const slow = new Promise((done) => setTimeout(done, 3000)).then(saved).then((r) => r || page);
    e.respondWith(Promise.race([page, slow]).catch(saved));
  } else if (FILES.includes(url.pathname)) e.respondWith(caches.match(url.pathname, { ignoreVary: true }).then((r) => r || fetch(request)));
});

// FR-14: the push is empty, so what is due is counted here from the app's own database (same rules as lib/study.ts).
const ask = (request) => new Promise((done, fail) => { request.onsuccess = () => done(request.result); request.onerror = () => fail(request.error); });

async function dueCount(now) {
  const open = indexedDB.open('flashcard');
  open.onupgradeneeded = () => open.transaction.abort(); // no database yet: leave creating it to the app
  const db = await ask(open);
  try {
    const all = (name) => ask(db.transaction(name).objectStore(name).getAll());
    const [cards, states, logs, meta] = await Promise.all([all('cards'), all('reviewStates'), all('reviewLogs'), all('meta')]);
    const d = new Date(now);
    const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const state = new Map(states.map((s) => [s.card_id, s]));
    const known = (c) => (c.tags || '').split(',').some((t) => t.trim() === 'đã thuộc');
    const live = cards.filter((c) => c.deleted_at === null && !known(c)).map((c) => state.get(c.id));
    const reviews = live.filter((s) => s && s.reps > 0 && s.due_at < tomorrow).length;
    const fresh = live.filter((s) => !s || !s.reps).length;
    const first = new Map();
    for (const l of logs) first.set(l.card_id, Math.min(l.reviewed_at, first.has(l.card_id) ? first.get(l.card_id) : Infinity));
    const introduced = [...first.values()].filter((t) => t >= today && t < tomorrow).length;
    const perDay = meta.find((m) => m.key === 'newPerDay');
    return reviews + Math.min(fresh, Math.max(0, (perDay ? perDay.value : 20) - introduced));
  } finally {
    db.close();
  }
}

self.addEventListener('push', (e) => {
  e.waitUntil(dueCount(Date.now()).catch(() => 0).then((n) => self.registration.showNotification('Đến giờ ôn từ',
    { body: n ? n + ' thẻ đến hạn' : 'Mở app để ôn từ.', tag: 'review', icon: '/icon-192.png' })));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => (open.length ? open[0].focus() : self.clients.openWindow('/'))));
});
`;

// '/' stands for index.html: the host redirects /index.html, and a redirected response cannot answer a page load.
export function serviceWorker(publicDir = 'public'): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const hash = createHash('sha256');
      const files = ['/'];
      for (const [name, out] of Object.entries(bundle)) {
        hash.update(name).update(out.type === 'chunk' ? out.code : out.source);
        if (name !== 'index.html' && !/^(assets\/)?about\b/.test(name)) files.push(`/${name}`);
      }
      for (const { name } of readdirSync(publicDir, { withFileTypes: true }).filter((f) => f.isFile())) { // folders (about/) are not the app shell
        hash.update(name).update(readFileSync(join(publicDir, name)));
        files.push(`/${name}`);
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(files, hash.digest('hex').slice(0, 12)) });
    },
  };
}
