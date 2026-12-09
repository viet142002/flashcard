import { cleanUrl } from '../lib/cards';
import { DEFAULT_SETTINGS, normalizeSettings } from '../lib/settings';
import { createTrigger } from '../lib/trigger';
import type { Msg } from '../messages';
import type { Deck, PickedText, Reply, Settings, SyncItem } from '../types';
import { readSelection, sentenceAround, type Picked } from './context';
import { openPopup, type Popup } from './popup';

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
  btn.textContent = 'Aa';
  btn.title = 'Tra từ';
  btn.setAttribute('style', 'all:initial;box-sizing:border-box;width:24px;height:24px;border-radius:6px;background:#2457d6;color:#fff;font:700 11px system-ui;cursor:pointer;text-align:center;line-height:24px');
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
    speak: (text) => { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; speechSynthesis.speak(u); },
    onSave: async (changes: SyncItem[]) => {
      const reply = await send({ type: 'save', changes });
      const card = changes.find((c) => c.table === 'cards' && c.row.deleted_at === null)?.row as { deck_id?: string } | undefined;
      if (reply.ok && card?.deck_id) void chrome.storage.sync.set({ settings: { ...settings, defaultDeckId: card.deck_id } }); // "last used deck"
      return reply;
    },
    onSignIn: async () => { const r = await send({ type: 'signIn' }); if (r.ok) void run(p, word, sentence); },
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

let queued = false;
function onSelectionChange() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    current = readSelection(document, settings, popupHost);
    trigger.select(current?.pick ?? null);
  });
}

document.addEventListener('selectionchange', onSelectionChange);
document.addEventListener('scroll', () => { if (iconHost && Math.abs(window.scrollY - iconScrollY) > 80) hideIcon(); }, { passive: true });
document.addEventListener('mousedown', (e) => { if (iconHost && !e.composedPath().includes(iconHost)) hideIcon(); }, true);

void chrome.storage.sync.get('settings').then((v) => { settings = normalizeSettings(v.settings); });
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'sync' && changes.settings) settings = normalizeSettings(changes.settings.newValue); });
