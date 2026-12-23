import { h } from '../dom';
import { buildCardUpdate, buildSave, buildUndo, cardMeanings, mergeMeanings, type SaveInput } from '../lib/cards';
import type { AiResult, ApiError, Deck, LookupResult, PickedText, Reply, SyncItem } from '../types';

const WIDTH = 360;
const MAX_HEIGHT = 480;
const MARGIN = 8;
const MIN_HEIGHT = 260; // enough for the fixed header, footer and a few meanings
const SHOWN = 3; // dictionary senses visible before "Xem thêm"
// Limits mirror the API: it rejects the whole save past them.
const MAX_MEANING = 500;
const MAX_MEANINGS_JSON = 2000;
const MAX_TAGS = 500;
const QUOTA = 'Máy chủ đã hết lượt hôm nay, thử lại sau.';
const POS_LABEL: Record<string, string> = { noun: 'danh từ', verb: 'động từ', adj: 'tính từ', adv: 'trạng từ', prep: 'giới từ' };

// The height is capped to the room on the chosen side, so content arriving later can never grow past the screen.
export function placePopup(anchor: PickedText['rect'], view: { width: number; height: number }): { left: number; top?: number; bottom?: number; maxHeight: number } {
  const left = Math.min(Math.max(anchor.left, MARGIN), view.width - WIDTH - MARGIN);
  const clamp = (y: number) => Math.min(Math.max(y, 0), view.height); // the selection may have scrolled away
  const top = clamp(anchor.top), bottom = clamp(anchor.bottom);
  const roomBelow = view.height - bottom - 2 * MARGIN;
  const roomAbove = top - 2 * MARGIN;
  const below = roomBelow >= MAX_HEIGHT || roomBelow >= roomAbove;
  const room = below ? roomBelow : roomAbove;
  // Both sides too small: pin to the screen edge and cover part of the page rather than leave the screen.
  if (room < MIN_HEIGHT) return { left, ...(below ? { bottom: MARGIN } : { top: MARGIN }), maxHeight: Math.min(MIN_HEIGHT, view.height - 2 * MARGIN) };
  return { left, ...(below ? { top: bottom + MARGIN } : { bottom: view.height - top + MARGIN }), maxHeight: Math.min(room, MAX_HEIGHT) };
}

export interface PopupOptions {
  host: HTMLElement;
  anchor: PickedText['rect'];
  word: string;
  sentence: string;
  url: string;
  speak(text: string): void;
  onSave(changes: SyncItem[]): Promise<Reply<unknown>>;
  onSignIn(): void | Promise<void>;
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

const ICONS = {
  speaker: 'M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  close: 'M6 6l12 12M18 6 6 18',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  down: 'M6 9l6 6 6-6',
};
function icon(name: keyof typeof ICONS): SVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

interface Item { text: string; from: 'dict' | 'ai' | 'manual'; checked: boolean; editing: boolean; flatIndex?: number }

// Borderless, same tokens as the web app: blocks are told apart by tone and space.
const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, sans-serif; }
[hidden] { display: none !important; }
.box { --bg: #fff; --fg: #1d1f2b; --muted: #636780; --fill: #eceef5; --accent: #3b5bdb; --accent-fg: #fff; --danger: #c92a2a;
  display: flex; flex-direction: column; width: ${WIDTH}px; max-height: ${MAX_HEIGHT}px; overflow: hidden; background: var(--bg); color: var(--fg);
  border-radius: 16px; box-shadow: 0 8px 28px rgba(0,0,0,.24); font-size: 14px; line-height: 1.45; }
.box:focus { outline: none; }
@media (prefers-color-scheme: dark) { .box { --bg: #1d1f2b; --fg: #eceef7; --muted: #a0a4bd; --fill: #2a2c3b; --accent: #7c93ff; --accent-fg: #101223; --danger: #ff8787; } }
.head { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; position: relative; min-height: 52px; padding: 8px 12px; padding-right: 48px; }
.head b { font-size: 20px; font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
.head .ipa, .head .chip { font-size: 12px; color: var(--muted); white-space: nowrap; } .chip::before { content: '· '; }
.head .icon:not(.close) { margin-left: auto; color: var(--accent); }
.head .close { position: absolute; top: 8px; right: 8px; }
.body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 0 12px 8px; }
.body::-webkit-scrollbar { width: 10px; } .body::-webkit-scrollbar-track { background: transparent; }
.body::-webkit-scrollbar-thumb { background: rgba(127,127,127,.4); border-radius: 99px; border: 3px solid transparent; background-clip: content-box; }
.foot { flex: none; display: grid; gap: 8px; padding: 8px 12px 12px; }
.sentence { background: var(--fill); border-radius: 10px; padding: 8px 10px; color: var(--fg); }
mark { background: transparent; color: inherit; font-weight: 700; }
.vi { font-size: 12px; color: var(--muted); min-height: 18px; }
.status { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-height: 40px; margin-top: 4px; padding: 0 12px; color: var(--muted); }
.status:empty { display: none; }
.list { display: grid; gap: 2px; margin-top: 8px; }
.row { display: flex; align-items: center; gap: 4px; min-height: 40px; border-radius: 10px; }
.row:has(input:checked) { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.pick { flex: 1; min-width: 0; align-self: stretch; display: flex; align-items: center; gap: 10px; padding: 6px 4px 6px 12px; cursor: pointer; }
.pick .text { flex: 1; overflow-wrap: anywhere; }
.row input[type=checkbox] { appearance: none; width: 18px; height: 18px; margin: 0; flex: none; display: grid; place-content: center; border-radius: 6px; background: var(--fill); box-shadow: inset 0 0 0 1.5px var(--muted); cursor: pointer; }
.row input[type=checkbox]:checked { background: var(--accent); box-shadow: none; }
.row input[type=checkbox]:checked::after { content: ''; width: 4px; height: 8px; margin-top: -2px; border: solid var(--accent-fg); border-width: 0 2px 2px 0; transform: rotate(45deg); }
.row input[type=checkbox]:disabled { opacity: .5; cursor: default; }
.row > input[type=checkbox] { margin-left: 12px; margin-right: 6px; }
.badge { font-size: 12px; font-weight: 600; color: var(--accent); }
.more { display: flex; justify-content: space-between; gap: 8px; }
.more button:only-child[data-role=add] { margin-left: auto; }
.example { margin-top: 8px; font-size: 12px; color: var(--muted); }
button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding: 6px 14px; border: 0; border-radius: 10px; background: var(--fill); color: inherit; font-size: 14px; cursor: pointer; }
button:not(:disabled):hover { filter: brightness(.95); }
@media (prefers-color-scheme: dark) { button:not(:disabled):hover { filter: brightness(1.15); } }
button.primary { background: var(--accent); color: var(--accent-fg); font-weight: 600; }
button:disabled { opacity: .5; cursor: not-allowed; }
button.icon { width: 36px; flex: none; padding: 0; background: transparent; color: var(--muted); }
button.link { background: transparent; color: var(--accent); padding: 6px 4px; }
button.deck { margin-right: auto; background: transparent; color: var(--muted); padding: 6px 4px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
select, input[type=text] { min-width: 0; min-height: 36px; border: 0; border-radius: 10px; background: var(--fill); color: inherit; font-size: 14px; padding: 6px 10px; }
.row input[type=text] { flex: 1; }
.line { display: flex; gap: 8px; align-items: center; } .line input, .line select { flex: 1; }
.dup { background: var(--fill); border-radius: 10px; padding: 8px 10px; }
.actions { display: flex; gap: 8px; align-items: center; justify-content: flex-end; flex-wrap: wrap; }
.note { margin-right: auto; } .error { color: var(--danger); }
.spinner { display: inline-block; flex: none; width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2s; } }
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
  let buildUndoChanges: (() => SyncItem[]) | null = null;
  let merged = false;
  let signingIn = false;
  let undoing = false;
  let expanded = false;
  let showDetails = false;
  // Kept apart from the meaning selection: a translation is worth showing even when it arrives after Save.
  let translated = { sentence: '', example: '' };
  const keepTranslation = (r: AiResult) => { translated = { sentence: r.sentence_vi ?? '', example: r.example_vi ?? '' }; };
  let focusItem: Item | null = null;
  const inputItem = new WeakMap<Element, Item>();
  const editable = () => phase === 'edit' || phase === 'saveError';
  let focused = false;

  const place = placePopup(o.anchor, { width: window.innerWidth, height: window.innerHeight });
  Object.assign(o.host.style, { position: 'fixed', zIndex: '2147483647', left: `${place.left}px`, top: place.top === undefined ? '' : `${place.top}px`, bottom: place.bottom === undefined ? '' : `${place.bottom}px` });

  const data = () => (typeof lookup === 'object' && 'data' in lookup ? lookup.data : null);
  const flat = () => [...new Set((data()?.entries ?? []).flatMap((e) => e.meanings))].slice(0, 30);
  const selectedDeck = () => session?.decks.find((d) => d.id === deckId) ?? null;
  const duplicate = () => data()?.duplicate ?? null;
  const chosen = () => items.filter((i) => i.checked && i.text.trim());
  const tooLong = (texts: string[]) => JSON.stringify(texts).length > MAX_MEANINGS_JSON;
  const hasChoice = () => !!session?.signedIn && !!selectedDeck() && chosen().length > 0;
  const canSave = () => hasChoice() && !tooLong(chosen().map((i) => i.text.trim()));
  const canMerge = () => { const old = duplicate(); return !!old && hasChoice() && !tooLong(mergeMeanings(old, chosen().map((i) => i.text))); };

  function pickDeck() {
    const decks = session?.decks ?? [];
    deckId = decks.find((d) => d.id === deckId)?.id ?? decks.find((d) => d.id === session?.defaultDeckId)?.id ?? decks.find((d) => d.is_default)?.id ?? decks[0]?.id ?? null;
  }

  function applyAi(r: AiResult) {
    if (aiResult) return; // already applied (sign-in re-runs the lookup)
    aiState = 'done';
    if (!editable()) return; // the card is being or has been saved: the screen must keep matching what was saved
    aiResult = r;
    const item: Item = { text: r.meaning_vi, from: 'ai', checked: false, editing: false };
    if (!touched) {
      // Nothing chosen by the user yet: the AI meaning replaces the dictionary sense it picked and becomes the selection.
      if (r.index >= 0) items = items.filter((i) => i.flatIndex !== r.index);
      items.forEach((i) => { i.checked = false; });
      item.checked = true;
    }
    items.unshift(item);
  }

  async function save(merge = false) {
    if ((phase !== 'edit' && phase !== 'saveError') || !(merge ? canMerge() : canSave())) return;
    merged = merge;
    phase = 'saving'; saveError = null; render();
    const d = data();
    if (merge) {
      const old = duplicate()!;
      const changes = buildCardUpdate(old, mergeMeanings(old, chosen().map((i) => i.text)), o.now());
      const at = changes[0]!.row.updated_at as number;
      await finish(changes, () => buildCardUpdate(old, cardMeanings(old.meaning_vi), o.now(), at));
      return;
    }
    const input: SaveInput = {
      cardId, deckId: deckId!, word: o.word, lemma: d?.lemma ?? o.word.toLowerCase(), ipa: d?.ipa ?? '',
      example: d?.entries.flatMap((e) => e.examples)[0] ?? '', sentence: o.sentence, sentenceVi: translated.sentence, url: o.url, tags: tags.trim(),
      meanings: items.filter((i) => i.checked).map((i) => ({ text: i.text, from: i.from })), now: o.now(),
    };
    await finish(buildSave(input), () => buildUndo(input, o.now()));
  }

  async function finish(changes: SyncItem[], undoWith: () => SyncItem[]) {
    const reply = await o.onSave(changes);
    if (closed) return;
    if (reply.ok) { phase = 'saved'; buildUndoChanges = undoWith; } else { phase = 'saveError'; saveError = reply.error; }
    render();
  }

  async function undo() {
    if (phase !== 'saved' || !buildUndoChanges || undoing) return;
    undoing = true; saveError = null; render();
    const reply = await o.onSave(buildUndoChanges());
    undoing = false;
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
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  const insidePopup = (e: Event) => e.target === o.host || !!e.composedPath?.().includes(o.host);
  const onOutside = (e: MouseEvent) => { if (!insidePopup(e)) close(); };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', onOutside, true);
  root.addEventListener('keydown', (ev) => {
    const e = ev as KeyboardEvent;
    // Enter on a button must stay that button's own action; Enter elsewhere in the popup saves.
    if (e.key === 'Enter' && !e.isComposing && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); void save(!!duplicate()); }
    e.stopPropagation(); // typing here must not trigger the host page's keyboard shortcuts
  });
  for (const type of ['keyup', 'keypress']) root.addEventListener(type, (e) => e.stopPropagation());

  const btn = (role: string, label: string, on: () => void, o2: { primary?: boolean; busy?: string } = {}) => {
    const el = h('button', { 'data-role': role, ...(o2.primary ? { class: 'primary' } : {}) });
    // While its action runs, the pressed button itself shows the spinner and cannot be pressed again.
    if (o2.busy) { el.append(spinner(), o2.busy); el.disabled = true; el.setAttribute('aria-busy', 'true'); }
    else el.append(label);
    el.addEventListener('click', on);
    return el;
  };
  const spinner = () => h('span', { class: 'spinner', 'aria-hidden': 'true' });

  async function signIn() {
    if (signingIn) return;
    signingIn = true; render();
    try { await o.onSignIn(); } finally { signingIn = false; render(); }
  }
  const signInButton = () => btn('signin', 'Đăng nhập bằng Google', () => void signIn(), { primary: true, busy: signingIn ? 'Đang đăng nhập…' : undefined });

  // Top line: lookup and AI progress only. Everything about saving appears next to the Save button.
  function statusView(): { text: string; loading?: boolean; buttons: HTMLElement[] } {
    const needSignIn = () => ({ text: 'Cần đăng nhập để tra và lưu từ.', buttons: [signInButton()] });
    const retry = () => btn('retry', 'Thử lại', () => { lookup = 'loading'; aiState = 'pending'; aiResult = null; translated = { sentence: '', example: '' }; phase = 'edit'; render(); o.onRetry(); });
    if (phase !== 'edit') return { text: '', buttons: [] };
    if (lookup === 'loading') return { text: 'Đang tra…', loading: true, buttons: [] };
    if ('error' in lookup) {
      if (lookup.error === 'auth') return needSignIn();
      return { text: lookup.error === 'offline' ? 'Mất mạng.' : lookup.error === 'limit' ? QUOTA : 'Lỗi máy chủ.', buttons: [retry()] };
    }
    if (session && !session.signedIn) return needSignIn();
    if (aiState === 'pending') return { text: 'AI đang chọn nghĩa…', loading: true, buttons: [] };
    if (aiState === 'limit') return { text: 'Hết lượt AI hôm nay', buttons: [] };
    if (aiState === 'error') return { text: 'Không gọi được AI, đang dùng nghĩa từ điển.', buttons: [] };
    return { text: '', buttons: [] };
  }

  function actionsView(): HTMLElement[] {
    const note = (text: string, alert = false) => h('span', { 'data-role': 'save-status', class: alert ? 'note error' : 'note', role: alert ? 'alert' : 'status' }, text);
    const busy = (merge: boolean) => (phase === 'saving' && merged === merge ? 'Đang lưu…' : undefined);
    saveButton = btn('save', duplicate() ? 'Tạo thẻ mới' : 'Lưu thẻ', () => void save(), { primary: !duplicate(), busy: busy(false) });
    mergeButton = duplicate() ? btn('merge', 'Thêm vào thẻ cũ', () => void save(true), { primary: true, busy: busy(true) }) : null;
    refreshSave();
    const buttons = mergeButton ? [saveButton, mergeButton] : [saveButton];
    if (phase === 'saved') {
      const undoButton = btn('undo', 'Hoàn tác', () => void undo(), { busy: undoing ? 'Đang hoàn tác…' : undefined });
      return [saveError ? note('Không hoàn tác được, thử lại.', true) : note(merged ? '✓ Đã thêm vào thẻ cũ' : `✓ Đã lưu vào ${selectedDeck()?.name ?? ''}`), undoButton];
    }
    if (phase === 'undone') return [note('Đã hoàn tác.')];
    if (phase === 'saveError') {
      if (saveError === 'auth') return [note('Cần đăng nhập lại.', true), signInButton()];
      return [note(saveError === 'offline' ? 'Mất mạng, chưa lưu được.' : saveError === 'limit' ? QUOTA : 'Lỗi máy chủ, chưa lưu được.', true), ...buttons];
    }
    return buttons;
  }

  function sentenceView(): HTMLElement {
    const box = h('div', { class: 'sentence' });
    const at = o.sentence.toLowerCase().indexOf(o.word.toLowerCase());
    if (at < 0) box.append(o.sentence);
    else box.append(o.sentence.slice(0, at), h('mark', {}, o.sentence.slice(at, at + o.word.length)), o.sentence.slice(at + o.word.length));
    if (translated.sentence) box.append(h('div', { class: 'vi', 'data-role': 'sentence-vi' }, translated.sentence));
    // Holds the translation's line so the meanings below do not jump when it arrives.
    else if (data() && aiState === 'pending' && phase === 'edit') box.append(h('div', { class: 'vi', 'data-role': 'sentence-wait' }));
    return box;
  }

  // Moving on to another row closes the one being typed in (a click would blur it in a real browser).
  const finishEdits = () => items.forEach((i) => { if (i.editing && i.text.trim()) i.editing = false; });

  function rowView(item: Item, index: number): HTMLElement {
    const row = h('div', { class: 'row', 'data-role': 'meaning', 'data-index': String(index) });
    const cb = h('input', { type: 'checkbox' });
    cb.checked = item.checked;
    cb.disabled = !editable();
    cb.addEventListener('change', () => { item.checked = cb.checked; touched = true; refreshSave(); });
    if (item.editing) {
      row.append(cb);
      const input = h('input', { type: 'text', 'data-role': 'edit-input' });
      input.maxLength = MAX_MEANING;
      input.value = item.text;
      input.disabled = !editable();
      inputItem.set(input, item);
      input.addEventListener('input', () => { item.text = input.value; item.from = 'manual'; touched = true; refreshSave(); });
      row.append(input);
    } else {
      const pick = h('label', { class: 'pick' }, cb, h('span', { class: 'text', 'data-role': 'text' }, item.text));
      if (item.from === 'ai') pick.append(h('span', { class: 'badge' }, 'AI'));
      row.append(pick);
      const edit = h('button', { 'data-role': 'edit', class: 'icon', title: 'Sửa nghĩa', 'aria-label': 'Sửa nghĩa' }, icon('pencil'));
      edit.disabled = !editable();
      edit.addEventListener('click', () => { finishEdits(); item.editing = true; touched = true; focusItem = item; render(); });
      row.append(edit);
    }
    return row;
  }

  let saveButton: HTMLButtonElement | null = null;
  let mergeButton: HTMLButtonElement | null = null;
  let lengthNote: HTMLElement | null = null;
  const refreshSave = () => {
    if (lengthNote) lengthNote.hidden = !tooLong(chosen().map((i) => i.text.trim()));
    if (phase === 'saving') return; // the pressed button stays locked while it spins
    if (saveButton) saveButton.disabled = !canSave() || !editable();
    if (mergeButton) mergeButton.disabled = !canMerge() || !editable();
  };

  function render() {
    if (closed) return;
    // Finished edits turn back into plain rows; an empty manual row stays open so the user can type.
    const typing = root.activeElement ? inputItem.get(root.activeElement) ?? null : null;
    const caret = typing ? [(root.activeElement as HTMLInputElement).selectionStart, (root.activeElement as HTMLInputElement).selectionEnd] : null;
    items.forEach((i) => { if (i.editing && i.text.trim() && i !== focusItem && i !== typing) i.editing = false; });
    const d = data();
    const status = statusView();
    const statusEl = h('div', { class: 'status', 'data-role': 'status' }, ...(status.loading ? [spinner()] : []), ...(status.text ? [status.text] : []), ...status.buttons);

    const head = h('div', { class: 'head' }, h('b', { 'data-role': 'word' }, o.word));
    if (d?.ipa) head.append(h('span', { class: 'ipa' }, d.ipa));
    for (const pos of new Set(d?.entries.map((e) => e.pos).filter(Boolean))) head.append(h('span', { class: 'chip', 'data-role': 'pos' }, POS_LABEL[pos] ?? pos));
    const speak = h('button', { 'data-role': 'speak', class: 'icon', title: 'Nghe phát âm', 'aria-label': 'Nghe phát âm' }, icon('speaker'));
    speak.addEventListener('click', () => o.speak(o.word));
    const x = h('button', { 'data-role': 'close', class: 'icon close', title: 'Đóng', 'aria-label': 'Đóng' }, icon('close'));
    x.addEventListener('click', close);
    head.append(speak, x);

    const body = h('div', { class: 'body', 'data-role': 'body' }, sentenceView());
    const box = h('div', { class: 'box', 'data-role': 'box', style: `width: ${WIDTH}px; max-height: ${place.maxHeight}px` }, head, body);

    const canEdit = !!d && editable();
    if (!d) body.append(statusEl);
    else {
      // Collapsed: the AI meaning, anything ticked or being typed, and the first few dictionary senses.
      let plain = 0;
      const compact = items.filter((i) => i.from === 'ai' || (plain++ < SHOWN) || i.checked || i.editing);
      const visible = expanded ? items : compact;
      // The status sits where the AI meaning will land, so its arrival replaces one row instead of pushing them all.
      const list = h('div', { class: 'list' }, statusEl, ...visible.map((i) => rowView(i, items.indexOf(i))));
      const extra = h('div', { class: 'more' });
      if (compact.length < items.length) {
        const more = btn('more', expanded ? 'Thu gọn' : `Xem thêm ${items.length - compact.length} nghĩa`, () => { expanded = !expanded; render(); });
        more.className = 'link';
        extra.append(more);
      }
      if (canEdit) {
        const add = h('button', { 'data-role': 'add', class: 'link' }, 'Tự gõ nghĩa');
        add.addEventListener('click', () => { finishEdits(); const fresh: Item = { text: '', from: 'manual', checked: true, editing: true }; items.push(fresh); touched = true; focusItem = fresh; render(); });
        extra.append(add);
      }
      body.append(list, extra);
      const example = d.entries.flatMap((e) => e.examples)[0];
      if (example) {
        const block = h('div', { class: 'example' }, `Ví dụ: ${example}`);
        if (translated.example) block.append(h('div', { class: 'vi', 'data-role': 'example-vi' }, translated.example));
        body.append(block);
      }

      const foot = h('div', { class: 'foot' });
      const deck = h('select', { 'data-role': 'deck', 'aria-label': 'Bộ thẻ' });
      for (const dk of session?.decks ?? []) deck.append(h('option', { value: dk.id }, dk.name));
      if (!session) { deck.append(h('option', { value: '' }, 'Đang tải bộ thẻ…')); deck.disabled = true; }
      if (deckId) deck.value = deckId;
      const tag = h('input', { type: 'text', 'data-role': 'tag', placeholder: 'tag', 'aria-label': 'Tag' });
      tag.value = tags;
      tag.maxLength = MAX_TAGS;
      tag.addEventListener('input', () => { tags = tag.value; });
      const panel = h('div', { class: 'line', 'data-role': 'details-panel' }, deck, tag);
      panel.hidden = !showDetails; // most saves keep the default deck and no tag
      const toggle = h('button', { 'data-role': 'details', class: 'deck', 'aria-expanded': String(showDetails) });
      const deckLabel = h('span');
      const nameDeck = () => {
        const name = selectedDeck()?.name ?? (session ? 'Chi tiết' : 'Đang tải bộ thẻ…');
        deckLabel.textContent = showDetails ? 'Ẩn chi tiết' : name; // open: the select already shows the deck
        toggle.setAttribute('aria-label', `Bộ thẻ: ${name}. Đổi bộ và tag`);
      };
      nameDeck();
      toggle.append(deckLabel, icon('down'));
      toggle.addEventListener('click', () => { showDetails = !showDetails; render(); });
      deck.addEventListener('change', () => { deckId = deck.value; nameDeck(); });
      const old = duplicate();
      if (old && editable()) foot.append(h('div', { class: 'dup', 'data-role': 'duplicate', role: 'status' }, `Đã có thẻ “${old.word}”: ${cardMeanings(old.meaning_vi).join('; ')}`));
      lengthNote = h('div', { class: 'error', 'data-role': 'too-long', role: 'alert' }, `Các nghĩa dài quá ${MAX_MEANINGS_JSON} ký tự, bỏ bớt nghĩa.`);
      foot.append(lengthNote, panel, h('div', { class: 'actions', 'data-role': 'actions' }, ...(editable() ? [toggle] : []), ...actionsView()));
      box.append(foot);
    }

    box.tabIndex = -1;
    const hadFocus = !focused || root.activeElement !== null;
    const scrolled = root.querySelector('[data-role=body]')?.scrollTop ?? 0;
    root.replaceChildren(h('style', {}, CSS), box);
    body.scrollTop = scrolled; // a redraw must not jump back to the top
    if (hadFocus) { focused = true; box.focus({ preventScroll: true }); } // a redraw must not drop focus out of the popup
    const refocus = focusItem ?? typing;
    if (refocus) {
      const input = root.querySelector(`[data-index="${items.indexOf(refocus)}"] [data-role=edit-input]`) as HTMLInputElement | null;
      input?.focus();
      if (input && !focusItem && caret?.[0] != null && caret[1] != null) input.setSelectionRange(caret[0], caret[1]);
      focusItem = null;
    }
  }

  render();

  return {
    close,
    setSession(s) {
      if (closed) return;
      session = s; pickDeck();
      if (s.signedIn && phase === 'saveError' && saveError === 'auth') phase = 'edit';
      render();
    },
    setLookup(r) {
      if (closed) return;
      if (!r.ok) { lookup = { error: r.error }; render(); return; }
      const again = data() !== null; // a re-run after signing in must not throw away the user's choices
      lookup = { data: r.data };
      if (r.data.ai) keepTranslation(r.data.ai);
      if (again) { if (r.data.ai) applyAi(r.data.ai); render(); return; }
      const list = flat();
      items = list.map((text, i) => ({ text, from: 'dict', checked: i === 0, editing: false, flatIndex: i }));
      if (!r.data.found || !list.length) { items = [{ text: '', from: 'manual', checked: true, editing: true }]; focusItem = items[0]; }
      touched = false;
      if (r.data.ai) applyAi(r.data.ai);
      render();
    },
    setAi(r) {
      if (closed || lookup === 'loading' || 'error' in lookup) return;
      if (r.ok) { keepTranslation(r.data); applyAi(r.data); }
      else aiState = r.error === 'limit' ? 'limit' : 'error';
      render();
    },
  };
}
