import { h } from './dom';
import { normalizeSettings } from './lib/settings';
import type { Msg } from './messages';
import type { Deck, Reply, Settings } from './types';

export type OptionsState = Settings & { decks: Deck[]; email?: string };
export interface OptionsHandlers { onChange(next: Settings): void; onSignOut(): void }

// "https://News.com/a?x=1" and "news.com" both mean the host news.com.
const toHost = (raw: string): string => {
  const t = raw.trim();
  try { return new URL(t.includes('://') ? t : `https://${t}`).hostname.toLowerCase(); } catch { return t.toLowerCase(); }
};

export function renderOptions(root: HTMLElement, state: OptionsState, hd: OptionsHandlers): void {
  let cur: Settings = { mode: state.mode, delayMs: state.delayMs, defaultDeckId: state.defaultDeckId, disabledHosts: state.disabledHosts };
  const commit = (patch: Partial<Settings>) => { cur = normalizeSettings({ ...cur, ...patch }); hd.onChange(cur); draw(); };

  function draw() {
    const mode = h('select', { 'data-role': 'mode' }, h('option', { value: 'click' }, 'Bấm icon'), h('option', { value: 'auto' }, 'Tự động'));
    mode.value = cur.mode;
    mode.addEventListener('change', () => commit({ mode: mode.value as Settings['mode'] }));

    const delay = h('input', { type: 'range', min: '200', max: '2000', step: '100', 'data-role': 'delay' });
    delay.value = String(cur.delayMs);
    delay.disabled = cur.mode !== 'auto';
    delay.addEventListener('input', () => { cur = normalizeSettings({ ...cur, delayMs: Number(delay.value) }); hd.onChange(cur); });

    const deck = h('select', { 'data-role': 'deck' }, ...state.decks.map((d) => h('option', { value: d.id }, d.name)));
    if (cur.defaultDeckId) deck.value = cur.defaultDeckId;
    deck.disabled = state.decks.length === 0;
    deck.addEventListener('change', () => commit({ defaultDeckId: deck.value }));

    const hostInput = h('input', { type: 'text', 'data-role': 'host-input', placeholder: 'ví dụ news.example.com' });
    const add = h('button', { 'data-role': 'add-host' }, 'Thêm');
    add.addEventListener('click', () => { const host = toHost(hostInput.value); if (host) commit({ disabledHosts: [...cur.disabledHosts, host] }); });
    const hosts = h('ul', {}, ...cur.disabledHosts.map((host) => {
      const rm = h('button', { 'data-role': 'remove-host' }, 'Xoá');
      rm.addEventListener('click', () => commit({ disabledHosts: cur.disabledHosts.filter((x) => x !== host) }));
      return h('li', {}, h('span', {}, host), rm);
    }));

    const out = h('button', { 'data-role': 'signout' }, 'Đăng xuất');
    out.addEventListener('click', hd.onSignOut);

    root.replaceChildren(
      h('h1', {}, 'Cài đặt'),
      h('section', {}, h('label', {}, 'Kiểu hiện popup: ', mode)),
      h('section', {}, h('label', {}, 'Thời gian chờ (ms): ', delay)),
      h('section', {}, h('label', {}, 'Bộ thẻ mặc định: ', deck)),
      h('section', {}, h('p', {}, 'Trang đã tắt'), hosts, hostInput, add),
      h('section', {}, h('p', {}, state.email ?? 'Chưa đăng nhập'), ...(state.email ? [out] : [])),
      h('section', {}, h('p', {}, 'Nguồn từ điển: ', h('a', { href: 'https://github.com/skypediacode/english-vietnamese-dictionary', target: '_blank', rel: 'noreferrer' }, 'english-vietnamese-dictionary (Skypedia)'), ', giấy phép CC BY-SA 4.0.')),
    );
  }
  draw();
}

async function main() {
  const send = async (m: Msg): Promise<Reply<any>> => { try { return (await chrome.runtime.sendMessage(m)) ?? { ok: false, error: 'offline' }; } catch { return { ok: false, error: 'offline' }; } };
  const root = document.getElementById('app')!;
  async function draw() {
    const settings = normalizeSettings((await chrome.storage.sync.get('settings')).settings);
    const session = await send({ type: 'session' });
    const signedIn = session.ok && session.data.signedIn;
    const decks = signedIn ? await send({ type: 'decks' }) : null;
    renderOptions(root, { ...settings, decks: decks?.ok ? decks.data : [], email: signedIn ? session.data.email : undefined }, {
      onChange: (next) => void chrome.storage.sync.set({ settings: next }),
      onSignOut: async () => { await send({ type: 'signOut' }); void draw(); },
    });
  }
  await draw();
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) void main();
