import { buildSave, buildUndo, type SaveInput } from '../lib/cards';
import type { AiResult, ApiError, Deck, LookupResult, PickedText, Reply, SyncItem } from '../types';

const WIDTH = 360;
const MAX_HEIGHT = 480;
const MARGIN = 8;
const POS_LABEL: Record<string, string> = { noun: 'danh từ', verb: 'động từ', adj: 'tính từ', adv: 'trạng từ', prep: 'giới từ' };

export function placePopup(anchor: PickedText['rect'], view: { width: number; height: number }): { left: number; top?: number; bottom?: number } {
  const left = Math.min(Math.max(anchor.left, MARGIN), view.width - WIDTH - MARGIN);
  const below = view.height - anchor.bottom - MARGIN;
  const above = anchor.top - MARGIN;
  return below >= MAX_HEIGHT || below >= above
    ? { left, top: anchor.bottom + MARGIN }
    : { left, bottom: view.height - anchor.top + MARGIN };
}

export interface PopupOptions {
  host: HTMLElement;
  anchor: PickedText['rect'];
  word: string;
  sentence: string;
  url: string;
  speak(text: string): void;
  onSave(changes: SyncItem[]): Promise<Reply<unknown>>;
  onSignIn(): void;
  onRetry(): void;
  onClose(): void;
  newId(): string;
  now(): number;
}

export interface Popup {
  close(): void;
  setLookup(r: Reply<LookupResult>): void;
  setAi(r: Reply<AiResult & { remaining: number }>): void;
  setSession(s: { signedIn: boolean; decks: Deck[]; defaultDeckId: string | null }): void;
}

interface Item { text: string; from: 'dict' | 'ai' | 'manual'; checked: boolean; editing: boolean; flatIndex?: number }

// Everything from the page or the API goes in through textContent, never innerHTML.
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (string | Node)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const kid of kids) el.append(kid);
  return el;
}

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, sans-serif; }
.box { --bg: #fff; --fg: #1d1d1f; --muted: #6b6b70; --line: #e2e2e6; --accent: #2457d6; --accent-fg: #fff;
  width: ${WIDTH}px; max-height: ${MAX_HEIGHT}px; overflow: auto; background: var(--bg); color: var(--fg);
  border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.2); font-size: 14px; line-height: 1.4; }
@media (prefers-color-scheme: dark) { .box { --bg: #1e1f22; --fg: #ececf0; --muted: #a0a0a8; --line: #3a3b40; --accent: #7aa2ff; --accent-fg: #11131a; } }
.head, .sentence, .status, .list, .example, .foot { padding: 8px 12px; border-bottom: 1px solid var(--line); }
.head { display: flex; gap: 8px; align-items: center; } .head .grow { flex: 1; }
.ipa, .pos, .muted { color: var(--muted); }
.sentence { color: var(--muted); } mark { background: transparent; color: var(--fg); font-weight: 700; }
.row { display: flex; gap: 8px; align-items: center; padding: 3px 0; } .row .text { flex: 1; } .row input[type=text] { flex: 1; }
.badge { font-size: 11px; background: var(--accent); color: var(--accent-fg); border-radius: 4px; padding: 0 5px; }
button { cursor: pointer; border: 1px solid var(--line); background: transparent; color: inherit; border-radius: 8px; padding: 4px 10px; }
button.primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
button:disabled { opacity: .45; cursor: not-allowed; }
.foot { display: grid; gap: 6px; border-bottom: 0; } .foot .line { display: flex; gap: 8px; align-items: center; }
select, input[type=text] { color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 6px; padding: 3px 6px; }
.status:empty { display: none; }
`;

export function openPopup(o: PopupOptions): Popup {
  const root = o.host.attachShadow({ mode: 'closed' });
  const cardId = o.newId();
  let closed = false;

  let lookup: 'loading' | { error: ApiError } | { data: LookupResult } = 'loading';
  let aiState: 'pending' | 'done' | 'limit' | 'error' = 'pending';
  let aiResult: AiResult | null = null;
  let session: { signedIn: boolean; decks: Deck[]; defaultDeckId: string | null } | null = null;
  let items: Item[] = [];
  let touched = false;
  let deckId: string | null = null;
  let tags = '';
  let phase: 'edit' | 'saving' | 'saved' | 'undone' | 'saveError' = 'edit';
  let saveError: ApiError | null = null;
  let savedInput: SaveInput | null = null;
  let focusItem: Item | null = null;
  let focused = false;

  const place = placePopup(o.anchor, { width: window.innerWidth, height: window.innerHeight });
  Object.assign(o.host.style, { position: 'fixed', zIndex: '2147483647', left: `${place.left}px`, top: place.top === undefined ? '' : `${place.top}px`, bottom: place.bottom === undefined ? '' : `${place.bottom}px` });

  const data = () => (typeof lookup === 'object' && 'data' in lookup ? lookup.data : null);
  const flat = () => [...new Set((data()?.entries ?? []).flatMap((e) => e.meanings))].slice(0, 30);
  const selectedDeck = () => session?.decks.find((d) => d.id === deckId) ?? null;
  const canSave = () => !!session?.signedIn && !!selectedDeck() && items.some((i) => i.checked && i.text.trim());

  function pickDeck() {
    const decks = session?.decks ?? [];
    deckId = decks.find((d) => d.id === deckId)?.id ?? decks.find((d) => d.id === session?.defaultDeckId)?.id ?? decks.find((d) => d.is_default)?.id ?? decks[0]?.id ?? null;
  }

  function applyAi(r: AiResult) {
    aiResult = r; aiState = 'done';
    const item: Item = { text: r.meaning_vi, from: 'ai', checked: false, editing: false };
    if (!touched) {
      // Nothing chosen by the user yet: the AI meaning replaces the dictionary sense it picked and becomes the selection.
      if (r.index >= 0) items = items.filter((i) => i.flatIndex !== r.index);
      items.forEach((i) => { i.checked = false; });
      item.checked = true;
    }
    items.unshift(item);
  }

  async function save() {
    if ((phase !== 'edit' && phase !== 'saveError') || !canSave()) return;
    phase = 'saving'; render();
    const d = data();
    const input: SaveInput = {
      cardId, deckId: deckId!, word: o.word, lemma: d?.lemma ?? o.word.toLowerCase(), ipa: d?.ipa ?? '',
      example: d?.entries.flatMap((e) => e.examples)[0] ?? '', sentence: o.sentence, url: o.url, tags: tags.trim(),
      meanings: items.filter((i) => i.checked).map((i) => ({ text: i.text, from: i.from })), now: o.now(),
    };
    const reply = await o.onSave(buildSave(input));
    if (closed) return;
    if (reply.ok) { phase = 'saved'; savedInput = input; } else { phase = 'saveError'; saveError = reply.error; }
    render();
  }

  async function undo() {
    if (phase !== 'saved' || !savedInput) return;
    const reply = await o.onSave(buildUndo(savedInput, o.now()));
    if (closed) return;
    if (reply.ok) phase = 'undone'; else { phase = 'saved'; saveError = reply.error; }
    render();
  }

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('mousedown', onOutside, true);
    o.host.remove();
    o.onClose();
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && !e.isComposing && insidePopup(e)) { e.preventDefault(); void save(); } // Enter typed elsewhere on the page is the page's business
  };
  const insidePopup = (e: Event) => e.target === o.host || !!e.composedPath?.().includes(o.host);
  const onOutside = (e: MouseEvent) => { if (!insidePopup(e)) close(); };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', onOutside, true);

  function statusView(): { text: string; buttons: HTMLElement[] } {
    const btn = (role: string, label: string, on: () => void, primary = false) => {
      const b = h('button', { 'data-role': role, ...(primary ? { class: 'primary' } : {}) }, label);
      b.addEventListener('click', on);
      return b;
    };
    const signIn = () => ({ text: 'Cần đăng nhập để tra và lưu từ.', buttons: [btn('signin', 'Đăng nhập bằng Google', () => o.onSignIn(), true)] });
    const retry = () => btn('retry', 'Thử lại', () => { lookup = 'loading'; aiState = 'pending'; phase = 'edit'; render(); o.onRetry(); });
    if (phase === 'saving') return { text: 'Đang lưu…', buttons: [] };
    if (phase === 'saved') return { text: `Đã lưu vào ${selectedDeck()?.name ?? ''}`, buttons: [btn('undo', 'Hoàn tác', () => void undo())] };
    if (phase === 'undone') return { text: 'Đã hoàn tác.', buttons: [] };
    if (phase === 'saveError') {
      if (saveError === 'auth') return signIn();
      return { text: saveError === 'offline' ? 'Mất mạng, chưa lưu được.' : 'Lỗi máy chủ, chưa lưu được.', buttons: [] };
    }
    if (lookup === 'loading') return { text: 'Đang tra…', buttons: [] };
    if ('error' in lookup) {
      if (lookup.error === 'auth') return signIn();
      return { text: lookup.error === 'offline' ? 'Mất mạng.' : 'Lỗi máy chủ.', buttons: [retry()] };
    }
    if (session && !session.signedIn) return signIn();
    if (aiState === 'pending') return { text: 'AI đang chọn nghĩa…', buttons: [] };
    if (aiState === 'limit') return { text: 'Hết lượt AI hôm nay', buttons: [] };
    if (aiState === 'error') return { text: 'Không gọi được AI, đang dùng nghĩa từ điển.', buttons: [] };
    return { text: '', buttons: [] };
  }

  function sentenceView(): HTMLElement {
    const box = h('div', { class: 'sentence' });
    const at = o.sentence.toLowerCase().indexOf(o.word.toLowerCase());
    if (at < 0) box.append(o.sentence);
    else box.append(o.sentence.slice(0, at), h('mark', {}, o.sentence.slice(at, at + o.word.length)), o.sentence.slice(at + o.word.length));
    return box;
  }

  function rowView(item: Item, index: number): HTMLElement {
    const row = h('div', { class: 'row', 'data-role': 'meaning', 'data-index': String(index) });
    const cb = h('input', { type: 'checkbox' });
    cb.checked = item.checked;
    cb.addEventListener('change', () => { item.checked = cb.checked; touched = true; refreshSave(); });
    row.append(cb);
    if (item.editing) {
      const input = h('input', { type: 'text', 'data-role': 'edit-input' });
      input.value = item.text;
      input.addEventListener('input', () => { item.text = input.value; item.from = 'manual'; touched = true; refreshSave(); });
      row.append(input);
    } else {
      row.append(h('span', { class: 'text', 'data-role': 'text' }, item.text));
      if (item.from === 'ai') row.append(h('span', { class: 'badge' }, 'AI'));
      const edit = h('button', { 'data-role': 'edit', title: 'Sửa nghĩa' }, '✎');
      edit.addEventListener('click', () => { item.editing = true; touched = true; focusItem = item; render(); });
      row.append(edit);
    }
    return row;
  }

  let saveButton: HTMLButtonElement | null = null;
  const refreshSave = () => { if (saveButton) saveButton.disabled = !canSave(); };

  function render() {
    if (closed) return;
    // Finished edits turn back into plain rows; an empty manual row stays open so the user can type.
    items.forEach((i) => { if (i.editing && i.text.trim() && i !== focusItem) i.editing = false; });
    const d = data();
    const status = statusView();
    const statusEl = h('div', { class: 'status', 'data-role': 'status' }, status.text, ...status.buttons);

    const head = h('div', { class: 'head' }, h('b', { 'data-role': 'word' }, o.word));
    if (d?.ipa) head.append(h('span', { class: 'ipa' }, d.ipa));
    const speak = h('button', { 'data-role': 'speak', title: 'Nghe phát âm' }, '🔊');
    speak.addEventListener('click', () => o.speak(o.word));
    head.append(speak);
    const pos = d?.entries[0]?.pos;
    if (pos) head.append(h('span', { class: 'pos' }, POS_LABEL[pos] ?? pos));
    head.append(h('span', { class: 'grow' }));
    const x = h('button', { 'data-role': 'close', title: 'Đóng' }, '✕');
    x.addEventListener('click', close);
    head.append(x);

    const box = h('div', { class: 'box', 'data-role': 'box', style: `width: ${WIDTH}px` }, head, sentenceView(), statusEl);

    const canEdit = !!d && phase !== 'saving' && phase !== 'saved' && phase !== 'undone';
    if (d) {
      const list = h('div', { class: 'list' }, ...items.map(rowView));
      if (canEdit) {
        const add = h('button', { 'data-role': 'add' }, '+ Tự gõ nghĩa');
        add.addEventListener('click', () => { const fresh: Item = { text: '', from: 'manual', checked: true, editing: true }; items.push(fresh); touched = true; focusItem = fresh; render(); });
        list.append(add);
      }
      box.append(list);
      const example = d.entries.flatMap((e) => e.examples)[0];
      if (example) box.append(h('div', { class: 'example muted' }, `Ví dụ: ${example}`));

      const foot = h('div', { class: 'foot' });
      const deck = h('select', { 'data-role': 'deck' });
      for (const dk of session?.decks ?? []) deck.append(h('option', { value: dk.id }, dk.name));
      if (deckId) deck.value = deckId;
      deck.addEventListener('change', () => { deckId = deck.value; });
      const tag = h('input', { type: 'text', 'data-role': 'tag', placeholder: 'tag' });
      tag.value = tags;
      tag.addEventListener('input', () => { tags = tag.value; });
      foot.append(h('div', { class: 'line' }, 'Bộ:', deck, 'Tag:', tag));
      const source = h('span', { class: 'muted' }, `Nguồn: ${aiResult ? aiResult.model : 'từ điển'}`);
      saveButton = h('button', { 'data-role': 'save', class: 'primary' }, 'Lưu thẻ');
      saveButton.addEventListener('click', () => void save());
      saveButton.disabled = !canSave() || !canEdit;
      foot.append(h('div', { class: 'line' }, source, h('span', { class: 'grow', style: 'flex:1' }), ...(phase === 'saved' || phase === 'undone' ? [] : [saveButton])));
      box.append(foot);
    }

    box.tabIndex = -1;
    const hadFocus = !focused || root.activeElement !== null;
    root.replaceChildren(h('style', {}, CSS), box);
    if (hadFocus) { focused = true; box.focus({ preventScroll: true }); } // a redraw must not drop focus out of the popup
    if (focusItem) {
      (root.querySelector(`[data-index="${items.indexOf(focusItem)}"] [data-role=edit-input]`) as HTMLInputElement | null)?.focus();
      focusItem = null;
    }
  }

  render();

  return {
    close,
    setSession(s) {
      if (closed) return;
      session = s; pickDeck(); render();
    },
    setLookup(r) {
      if (closed) return;
      if (!r.ok) { lookup = { error: r.error }; render(); return; }
      lookup = { data: r.data };
      const list = flat();
      items = list.map((text, i) => ({ text, from: 'dict', checked: i === 0, editing: false, flatIndex: i }));
      if (!r.data.found || !list.length) { items = [{ text: '', from: 'manual', checked: true, editing: true }]; focusItem = items[0]; }
      touched = false;
      if (r.data.ai) applyAi(r.data.ai);
      render();
    },
    setAi(r) {
      if (closed || lookup === 'loading' || 'error' in lookup) return;
      if (r.ok) applyAi({ index: r.data.index, meaning_vi: r.data.meaning_vi, note: r.data.note, model: r.data.model });
      else aiState = r.error === 'limit' ? 'limit' : 'error';
      render();
    },
  };
}
