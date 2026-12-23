import { config } from './config';
import { h } from './dom';
import { normalizeSettings } from './lib/settings';
import { availableUpdate, DOWNLOAD_URL } from './lib/update';
import type { Msg } from './messages';
import type { Reply, Summary } from './types';

export interface MenuState { signedIn: boolean; email?: string; summary?: Summary; loading?: boolean; host: string; hostEnabled: boolean; webUrl: string; update?: string }
export interface MenuHandlers { onToggleHost(): void; onSignIn(): void; onOpenWeb(): void; onOpenOptions(): void; onUpdate(): void }

const firstMeaning = (json: string): string => {
  try { const v = JSON.parse(json); return Array.isArray(v) && typeof v[0] === 'string' ? v[0] : ''; } catch { return ''; }
};

function gearIcon(): SVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10.3 3h3.4l.5 2.4 1.7 1 2.3-.8 1.7 3-1.8 1.6v2l1.8 1.6-1.7 3-2.3-.8-1.7 1-.5 2.4h-3.4l-.5-2.4-1.7-1-2.3.8-1.7-3 1.8-1.6v-2L4.1 8.6l1.7-3 2.3.8 1.7-1z');
  svg.append(path);
  return svg;
}

export function renderMenu(root: HTMLElement, s: MenuState, hd: MenuHandlers): void {
  const button = (role: string, label: string, on: () => void, primary = false) => {
    const b = h('button', { 'data-role': role, ...(primary ? { class: 'primary' } : {}) }, label);
    b.addEventListener('click', on);
    return b;
  };
  const gear = h('button', { 'data-role': 'open-options', class: 'icon', title: 'Cài đặt', 'aria-label': 'Cài đặt' }, gearIcon());
  gear.addEventListener('click', hd.onOpenOptions);
  const kids: Node[] = [h('div', { class: 'top' }, h('span', { class: 'muted' }, s.signedIn ? s.email ?? '' : ''), gear)];
  if (!s.signedIn) {
    kids.push(h('p', {}, 'Đăng nhập để tra và lưu từ.'), button('signin', 'Đăng nhập bằng Google', hd.onSignIn, true));
  } else {
    if (s.loading) kids.push(h('p', { role: 'status' }, 'Đang tải…'));
    if (s.summary) kids.push(h('p', { 'data-role': 'due' }, h('b', {}, String(s.summary.due)), ' thẻ đến hạn'));
    if (s.webUrl) kids.push(button('open-web', 'Mở web để ôn', hd.onOpenWeb, true));
    if (s.summary) kids.push(h('p', { class: 'muted' }, `AI còn lại hôm nay: ${s.summary.aiRemaining}`));
    if (s.host) {
      const toggle = h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'data-role': 'host-toggle' });
      toggle.checked = s.hostEnabled;
      toggle.addEventListener('click', hd.onToggleHost);
      kids.push(h('label', { class: 'site' }, h('span', {}, 'Bật trên trang này', h('small', {}, s.host)), toggle));
    }
    if (s.summary?.recent.length) {
      kids.push(h('p', { class: 'muted' }, 'Lưu gần nhất'), h('ul', {}, ...s.summary.recent.map((r) => {
        const meaning = firstMeaning(r.meaning_vi);
        // one line each; the full text is in the tooltip
        return h('li', { title: `${r.word}: ${meaning}` }, h('b', {}, r.word), ' ', h('span', { class: 'muted' }, meaning));
      })));
    }
  }
  if (s.update) kids.push(button('update', `Có bản mới ${s.update}, tải về`, hd.onUpdate));
  root.replaceChildren(h('div', { class: 'menu' }, ...kids));
}

async function main() {
  const send = async (m: Msg): Promise<Reply<any>> => { try { return (await chrome.runtime.sendMessage(m)) ?? { ok: false, error: 'offline' }; } catch { return { ok: false, error: 'offline' }; } };
  const root = document.getElementById('app')!;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = '';
  try { const u = new URL(tab?.url ?? ''); if (u.protocol === 'http:' || u.protocol === 'https:') host = u.hostname.toLowerCase(); } catch { /* not a web page */ }

  let update = '';
  const shown: { last?: { state: MenuState; handlers: MenuHandlers } } = {};
  const paint = (state: MenuState, handlers: MenuHandlers) => { shown.last = { state, handlers }; renderMenu(root, { ...state, update }, handlers); };
  async function draw() {
    // Read storage directly: asking the service worker would wait for it to start before anything shows.
    const [synced, local] = await Promise.all([chrome.storage.sync.get('settings'), chrome.storage.local.get(['token', 'email'])]);
    const settings = normalizeSettings(synced.settings);
    const signedIn = !!local.token;
    const state: MenuState = {
      signedIn, email: local.email as string | undefined, loading: signedIn,
      host, hostEnabled: !settings.disabledHosts.includes(host), webUrl: config.webUrl,
    };
    const handlers: MenuHandlers = {
      onToggleHost: async () => {
        const next = settings.disabledHosts.includes(host) ? settings.disabledHosts.filter((x) => x !== host) : [...settings.disabledHosts, host];
        await chrome.storage.sync.set({ settings: { ...settings, disabledHosts: next } });
        void draw();
      },
      onSignIn: async () => { await send({ type: 'signIn' }); void draw(); },
      onOpenWeb: () => void chrome.tabs.create({ url: config.webUrl }),
      onOpenOptions: () => void chrome.runtime.openOptionsPage(),
      onUpdate: () => void chrome.tabs.create({ url: DOWNLOAD_URL }),
    };
    paint(state, handlers); // everything local shows at once; the summary needs the network
    if (!signedIn) return;
    const summary = await send({ type: 'summary' });
    paint({ ...state, loading: false, signedIn: summary.ok || summary.error !== 'auth', summary: summary.ok ? summary.data : undefined }, handlers);
  }
  await draw();
  update = await availableUpdate({
    current: chrome.runtime.getManifest().version, fetch, now: Date.now(),
    storage: { get: async (k) => (await chrome.storage.local.get(k))[k], set: (o) => chrome.storage.local.set(o) },
  });
  if (update && shown.last) paint(shown.last.state, shown.last.handlers); // no second summary request
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) void main();
