import { h } from './dom';
import { normalizeSettings } from './lib/settings';
import { englishVoices, speak } from './lib/speech';
import type { Msg } from './messages';
import type { Deck, Reply, Settings } from './types';

export type OptionsState = Settings & { decks: Deck[]; email?: string; voices: { voiceURI: string; name: string; lang: string }[] };
export interface OptionsHandlers { onChange(next: Settings): void; onTestVoice(s: Settings): void; onSignOut(): void }

// "https://News.com/a?x=1" and "news.com" both mean the host news.com.
const toHost = (raw: string): string => {
  const t = raw.trim();
  try { return new URL(t.includes('://') ? t : `https://${t}`).hostname.toLowerCase(); } catch { return t.toLowerCase(); }
};

export function renderOptions(root: HTMLElement, state: OptionsState, hd: OptionsHandlers): void {
  let cur: Settings = normalizeSettings(state); // drops decks, email and voices
  const commit = (patch: Partial<Settings>) => { cur = normalizeSettings({ ...cur, ...patch }); hd.onChange(cur); draw(); };

  const row = (title: string, ...controls: Node[]) => h('label', { class: 'row' }, h('span', {}, title), ...controls);
  const group = (title: string, ...kids: Node[]) => h('section', {}, h('h2', {}, title), h('div', { class: 'card' }, ...kids));
  const button = (role: string, label: string, on: () => void, attrs: Record<string, string> = {}) => {
    const b = h('button', { 'data-role': role, ...attrs }, label);
    b.addEventListener('click', on);
    return b;
  };

  function draw() {
    const modeButton = (value: Settings['mode'], label: string) => {
      const b = h('button', { 'data-value': value, 'aria-pressed': String(cur.mode === value) }, label);
      b.addEventListener('click', () => {
        commit({ mode: value });
        (root.querySelector(`[data-value="${value}"]`) as HTMLElement).focus(); // the redraw dropped keyboard focus
      });
      return b;
    };
    const mode = h('div', { class: 'segmented', 'data-role': 'mode', role: 'group', 'aria-label': 'Kiểu hiện popup' }, modeButton('click', 'Bấm icon'), modeButton('auto', 'Tự động'));

    const delay = h('input', { type: 'range', min: '200', max: '2000', step: '100', 'data-role': 'delay' });
    delay.value = String(cur.delayMs);
    delay.disabled = cur.mode !== 'auto';
    const delayValue = h('output', { 'data-role': 'delay-value' }, `${cur.delayMs} ms`);
    delay.addEventListener('input', () => {
      cur = normalizeSettings({ ...cur, delayMs: Number(delay.value) });
      delayValue.textContent = `${cur.delayMs} ms`; // no redraw: it would drop the drag
      hd.onChange(cur);
    });

    const deck = h('select', { 'data-role': 'deck' }, ...state.decks.map((d) => h('option', { value: d.id }, d.name)));
    if (cur.defaultDeckId) deck.value = cur.defaultDeckId;
    deck.disabled = state.decks.length === 0;
    deck.addEventListener('change', () => commit({ defaultDeckId: deck.value }));

    const highlight = h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'data-role': 'highlight' });
    highlight.checked = cur.highlight;
    highlight.addEventListener('change', () => commit({ highlight: highlight.checked }));

    const voice = h('select', { 'data-role': 'voice' }, h('option', { value: '' }, 'Mặc định (giọng Mỹ)'),
      ...state.voices.map((v) => h('option', { value: v.voiceURI }, `${v.name} (${v.lang})`)));
    voice.value = state.voices.some((v) => v.voiceURI === cur.voiceURI) ? cur.voiceURI : '';
    voice.addEventListener('change', () => commit({ voiceURI: voice.value }));
    const rate = h('input', { type: 'range', min: '0.5', max: '1.5', step: '0.1', 'data-role': 'rate' });
    rate.value = String(cur.rate);
    rate.addEventListener('change', () => commit({ rate: Number(rate.value) }));

    const hostInput = h('input', { type: 'text', 'data-role': 'host-input', placeholder: 'ví dụ news.example.com', 'aria-label': 'Tên trang cần tắt' });
    const addHost = () => { const host = toHost(hostInput.value); if (host) commit({ disabledHosts: [...cur.disabledHosts, host] }); };
    hostInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) addHost(); });
    const hosts = cur.disabledHosts.length
      ? h('ul', {}, ...cur.disabledHosts.map((host) => h('li', { class: 'row' }, h('span', {}, host),
        button('remove-host', 'Bật lại', () => commit({ disabledHosts: cur.disabledHosts.filter((x) => x !== host) }), { class: 'link', 'aria-label': `Bật lại trên ${host}` }))))
      : h('p', { class: 'row muted' }, 'Chưa tắt trang nào.');

    root.replaceChildren(h('div', { class: 'options' },
      h('h1', {}, 'Cài đặt'),
      group('Popup tra từ', h('div', { class: 'row' }, h('span', {}, 'Kiểu hiện popup'), mode), row('Thời gian chờ', delay, delayValue), row('Bộ thẻ mặc định', deck)),
      group('Khi đọc trang', row('Tô từ đã lưu', highlight), h('p', { class: 'muted source' }, 'Không tô từ của bộ từ thông dụng và từ bạn đã nhớ chắc.')),
      group('Giọng đọc', row('Giọng', voice), row('Tốc độ đọc', rate, h('output', {}, String(cur.rate))),
        h('div', { class: 'row end' }, button('test-voice', 'Nghe thử', () => hd.onTestVoice(cur)))),
      group('Trang đã tắt', hosts, h('div', { class: 'row' }, hostInput, button('add-host', 'Thêm', addHost))),
      group('Tài khoản', h('div', { class: 'row' }, h('span', {}, state.email ?? 'Chưa đăng nhập'), ...(state.email ? [button('signout', 'Đăng xuất', hd.onSignOut)] : []))),
      h('p', { class: 'muted source' }, 'Nguồn từ điển: ', h('a', { href: 'https://github.com/skypediacode/english-vietnamese-dictionary', target: '_blank', rel: 'noreferrer' }, 'english-vietnamese-dictionary (Skypedia)'), ', giấy phép CC BY-SA 4.0.'),
    ));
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
    renderOptions(root, { ...settings, voices: englishVoices(), decks: decks?.ok ? decks.data : [], email: signedIn ? session.data.email : undefined }, {
      onChange: (next) => void chrome.storage.sync.set({ settings: next }),
      onTestVoice: (s) => speak('This is how it sounds.', s),
      onSignOut: async () => { await send({ type: 'signOut' }); void draw(); },
    });
  }
  speechSynthesis.onvoiceschanged = () => void draw(); // the list arrives after the page opens
  await draw();
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) void main();
