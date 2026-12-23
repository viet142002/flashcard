import { config } from '../config';
import { cleanUrl } from '../lib/cards';
import { DEFAULT_SETTINGS, normalizeSettings, WORDS_TTL } from '../lib/settings';
import { englishVoices, speak } from '../lib/speech';
import { createTrigger } from '../lib/trigger';
import type { Msg } from '../messages';
import type { Deck, PickedText, Reply, SavedWord, SavedWords, Settings, SyncItem } from '../types';
import { readSelection, sentenceAround, type Picked } from './context';
import { canHighlight, showNotice, startHighlight, type Highlighting } from './highlight';
import { openPopup, type Popup } from './popup';
import { watchSelection } from './watch';

let settings: Settings = DEFAULT_SETTINGS;
let current: Picked | null = null;
let popup: Popup | null = null;
let popupHost: HTMLElement | null = null;
let iconHost: HTMLElement | null = null;
let iconScrollY = 0;

const send = async (msg: Msg): Promise<Reply<any>> => {
  try {
    return (await chrome.runtime.sendMessage(msg)) ?? { ok: false, error: 'offline' };
  } catch {
    return { ok: false, error: 'offline' }; // extension reloaded or worker unreachable
  }
};

function hideIcon() { iconHost?.remove(); iconHost = null; }

function showIcon(sel: PickedText) {
  hideIcon();
  const host = document.createElement('div');
  const left = Math.min(sel.rect.right + 4, window.innerWidth - 32);
  const top = Math.max(4, (sel.rect.top + sel.rect.bottom) / 2 - 12);
  Object.assign(host.style, { position: 'fixed', zIndex: '2147483646', left: `${left}px`, top: `${top}px`, width: '24px', height: '24px' });
  const root = host.attachShadow({ mode: 'closed' });
  const btn = document.createElement('button');
  btn.textContent = '★';
  btn.title = 'Tra từ';
  btn.setAttribute('aria-label', 'Tra từ');
  btn.setAttribute('style', 'all:initial;box-sizing:border-box;width:24px;height:24px;border-radius:50%;background:#3b5bdb;color:#ffd43b;font:16px system-ui;cursor:pointer;text-align:center;line-height:23px;box-shadow:0 2px 8px rgba(0,0,0,.3)');
  btn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the page selection alive
  btn.addEventListener('click', () => openFor(sel));
  root.append(btn);
  document.documentElement.append(host);
  iconHost = host;
  iconScrollY = window.scrollY;
}

function openFor(sel: PickedText) {
  if (!current || current.pick !== sel) return;
  hideIcon();
  popup?.close();
  const host = document.createElement('div');
  document.documentElement.append(host);
  popupHost = host;
  const word = sel.text;
  const sentence = sentenceAround(current.range, word);
  const url = cleanUrl(location.href);

  const p = openPopup({
    host, anchor: sel.rect, word, sentence, url,
    speak: (text) => speak(text, settings),
    onSave: async (changes: SyncItem[]) => {
      const reply = await send({ type: 'save', changes });
      // Only a new card (it comes with a review state) says which deck was last used.
      const card = changes.some((c) => c.table === 'review_states') ? changes.find((c) => c.table === 'cards')?.row as { deck_id?: string } | undefined : undefined;
      if (reply.ok && card?.deck_id) void chrome.storage.sync.set({ settings: { ...settings, defaultDeckId: card.deck_id } }); // "last used deck"
      return reply;
    },
    onSignIn: async () => { const r = await send({ type: 'signIn' }); if (r.ok) await run(p, word, sentence); },
    onRetry: () => void run(p, word, sentence),
    onClose: () => { popup = null; popupHost = null; },
    newId: () => crypto.randomUUID(),
    now: () => Date.now(),
  });
  popup = p;
  void run(p, word, sentence);
}

// Dictionary first, then AI; the popup is already on screen and fills in as replies arrive.
async function run(p: Popup, word: string, sentence: string) {
  const session = await send({ type: 'session' });
  if (!session.ok || !session.data.signedIn) {
    p.setSession({ signedIn: false, decks: [], defaultDeckId: settings.defaultDeckId });
    p.setLookup({ ok: false, error: 'auth' });
    return;
  }
  void send({ type: 'decks' }).then((r) => p.setSession({ signedIn: true, decks: r.ok ? (r.data as Deck[]) : [], defaultDeckId: settings.defaultDeckId }));
  const lookup = await send({ type: 'lookup', word, sentence });
  p.setLookup(lookup);
  if (lookup.ok && !lookup.data.ai) p.setAi(await send({ type: 'lookupAi', word, sentence }));
}

const trigger = createTrigger({ getSettings: () => settings, onIcon: showIcon, onOpen: openFor, onHide: hideIcon });

watchSelection(document, {
  onStart: () => trigger.select(null), // a new drag: drop the old icon and any pending auto lookup
  onSettled: () => {
    current = readSelection(document, settings, popupHost);
    trigger.select(current?.pick ?? null);
  },
  isOwn: (e) => e.composedPath().some((n) => n === iconHost || n === popupHost || highlighting?.owns(n)),
});
document.addEventListener('scroll', () => { if (iconHost && Math.abs(window.scrollY - iconScrollY) > 80) hideIcon(); }, { passive: true });

englishVoices(); // Chrome loads the voice list on first request; ask now so the first click has it

// FR-29: mark saved words, unless switched off for the browser or for this site.
let highlighting: Highlighting | null = null;
function drawHighlights(words: SavedWords | undefined) {
  highlighting?.stop();
  highlighting = null;
  if (!words?.list.length || !document.body || !canHighlight() || !highlightWanted()) return;
  highlighting = startHighlight({ doc: document, words: words.list, webUrl: config.webUrl, speak: (text) => speak(text, settings), onKnown: (word) => void markKnown(word, true), busy: () => popup !== null });
}
const highlightWanted = () => settings.highlight && !settings.disabledHosts.includes(location.hostname.toLowerCase());

// FR-32
async function markKnown(word: SavedWord, known: boolean) {
  const r = await send({ type: 'known', word, known });
  if (!r.ok) showNotice(document, r.error === 'offline' ? 'Mất mạng, chưa lưu được.' : r.error === 'auth' ? 'Đăng nhập lại để lưu.' : 'Chưa lưu được, thử lại.');
  else if (known) showNotice(document, `Đã thuộc: ${word.word}`, { label: 'Hoàn tác', run: () => void markKnown(word, false) });
}

async function refreshHighlights() {
  const { words, email } = await chrome.storage.local.get(['words', 'email']) as { words?: SavedWords; email?: string };
  drawHighlights(words);
  // A fresh list comes back through storage. Checked here too, so most pages do not wake the background.
  if (email && canHighlight() && highlightWanted() && !(words && Date.now() - words.at < WORDS_TTL)) void send({ type: 'words' });
}

void chrome.storage.sync.get('settings').then((v) => { settings = normalizeSettings(v.settings); return refreshHighlights(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.settings) {
    const before = highlightWanted();
    settings = normalizeSettings(changes.settings.newValue);
    if (highlightWanted() !== before) void refreshHighlights();
  }
  if (area === 'local' && changes.words) drawHighlights(changes.words.newValue as SavedWords | undefined);
});
