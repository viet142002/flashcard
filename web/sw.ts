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
  // Pages: network first so a new release shows at once; the saved shell when there is no network or it hangs.
  if (request.mode === 'navigate') {
    const page = fetch(request);
    const saved = () => caches.match('/', { ignoreVary: true });
    const slow = new Promise((done) => setTimeout(done, 3000)).then(saved).then((r) => r || page);
    e.respondWith(Promise.race([page, slow]).catch(saved));
  } else if (FILES.includes(url.pathname)) e.respondWith(caches.match(url.pathname, { ignoreVary: true }).then((r) => r || fetch(request)));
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
        if (name !== 'index.html') files.push(`/${name}`);
      }
      for (const name of readdirSync(publicDir)) {
        hash.update(name).update(readFileSync(join(publicDir, name)));
        files.push(`/${name}`);
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(files, hash.digest('hex').slice(0, 12)) });
    },
  };
}
