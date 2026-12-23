import { config } from './config';
import { createApi, type Api } from './lib/api';
import { buildGoogleAuthUrl, idTokenNonce, parseIdToken } from './lib/auth';
import type { Msg } from './messages';
import { cardMeanings } from './lib/cards';
import { WORDS_TTL } from './lib/settings';
import type { Deck, Reply, SavedWord, SavedWords, SyncItem } from './types';

export interface BackgroundDeps {
  storage: { get(k: string): Promise<unknown>; set(o: Record<string, unknown>): Promise<void>; remove(k: string): Promise<void> };
  api: Api;
  launchAuth(url: string): Promise<string>;
  redirectUri: string;
  clientId: string;
  newNonce(): string;
  now(): number;
}

export function createBackground(d: BackgroundDeps): (msg: Msg) => Promise<Reply<unknown>> {
  const fail = (error: 'auth' | 'offline' | 'limit' | 'server'): Reply<never> => ({ ok: false, error });
  const signedOut = async () => { await d.storage.remove('token'); await d.storage.remove('email'); await d.storage.remove('words'); };

  // An expired session must be forgotten, or every later call keeps failing with 401.
  async function guard<T>(call: Promise<Reply<T>>): Promise<Reply<T>> {
    const r = await call;
    if (!r.ok && r.error === 'auth') await signedOut();
    return r;
  }

  async function signIn(): Promise<Reply<unknown>> {
    let idToken: string | null;
    const nonce = d.newNonce();
    try {
      idToken = parseIdToken(await d.launchAuth(buildGoogleAuthUrl({ clientId: d.clientId, redirectUri: d.redirectUri, nonce })));
    } catch {
      return fail('auth');
    }
    if (!idToken || idTokenNonce(idToken) !== nonce) return fail('auth');
    const r = await d.api.login(idToken);
    if (!r.ok) return r;
    await d.storage.remove('words'); // could be another account's
    await d.storage.set({ token: r.data.token, email: r.data.user.email });
    return { ok: true, data: { email: r.data.user.email } };
  }

  async function decks(): Promise<Reply<Deck[]>> {
    const r = await guard(d.api.decks());
    if (!r.ok) return r;
    return { ok: true, data: r.data.decks.sort((a, b) => b.is_default - a.is_default || a.name.localeCompare(b.name)) };
  }

  // FR-29: the words to mark on pages, kept in storage where every tab can read them.
  let loading: Promise<Reply<unknown>> | null = null;
  async function loadWords(): Promise<Reply<unknown>> {
    const token = await d.storage.get('token');
    const kept = (await d.storage.get('words')) as SavedWords | undefined;
    if (!token || (kept && d.now() - kept.at < WORDS_TTL)) return { ok: true, data: null };
    const r = await guard(d.api.words());
    if (!r.ok) return r;
    if ((await d.storage.get('token')) === token) await d.storage.set({ words: { at: d.now(), list: r.data.words } satisfies SavedWords }); // not after signing out
    return { ok: true, data: null };
  }
  const words = () => (loading ??= loadWords().finally(() => { loading = null; }));

  async function save(changes: SyncItem[]): Promise<Reply<unknown>> {
    const r = await guard(d.api.push(changes));
    const cards = changes.filter((c) => c.table === 'cards').map((c) => c.row);
    if (!r.ok || !cards.length) return r;
    await loading; // a list on its way would overwrite this one
    const kept = (await d.storage.get('words')) as SavedWords | undefined;
    if (!kept) return r;
    let list = kept.list;
    for (const c of cards) {
      list = list.filter((w) => w.id !== c.id);
      if (!c.deleted_at && c.meaning_source !== 'bo-san') list = [{ id: String(c.id), word: String(c.word), lemma: String(c.lemma), meaning: cardMeanings(String(c.meaning_vi))[0] ?? '' }, ...list];
    }
    await d.storage.set({ words: { ...kept, list } });
    return r;
  }

  // FR-32: the server tags the card; the list here changes at once so every tab redraws.
  async function known(word: SavedWord, value: boolean): Promise<Reply<unknown>> {
    const r = await guard(d.api.markKnown(word.id, value));
    if (!r.ok) return r;
    await loading;
    const kept = (await d.storage.get('words')) as SavedWords | undefined;
    if (kept) {
      const others = kept.list.filter((w) => w.id !== word.id);
      await d.storage.set({ words: { ...kept, list: value ? others : [word, ...others] } });
    }
    return r;
  }

  return async (msg) => {
    switch (msg?.type) {
      case 'session': {
        const token = await d.storage.get('token');
        return { ok: true, data: token ? { signedIn: true, email: await d.storage.get('email') } : { signedIn: false } };
      }
      case 'signIn': return signIn();
      case 'signOut':
        await signedOut();
        return { ok: true, data: null };
      case 'lookup': return guard(d.api.lookup(msg.word, msg.sentence));
      case 'lookupAi': return guard(d.api.lookupAi(msg.word, msg.sentence));
      case 'summary': return guard(d.api.summary());
      case 'words': return words();
      case 'known': return known(msg.word, msg.known);
      case 'save': return save(msg.changes);
      case 'decks': return decks();
      default: return fail('server');
    }
  };
}

// Chrome wiring; skipped when the file is imported by tests.
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  const local = chrome.storage.local;
  const storage: BackgroundDeps['storage'] = {
    get: async (k) => (await local.get(k))[k],
    set: (o) => local.set(o),
    remove: (k) => local.remove(k),
  };
  const api = createApi({ baseUrl: config.apiBase, getToken: async () => ((await storage.get('token')) as string | undefined) ?? null });
  const handle = createBackground({
    storage, api, clientId: config.googleClientId, redirectUri: chrome.identity.getRedirectURL(),
    launchAuth: async (url) => {
      const redirected = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
      if (!redirected) throw new Error('no redirect');
      return redirected;
    },
    newNonce: () => crypto.randomUUID(),
    now: () => Date.now(),
  });
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    handle(msg).then(sendResponse, () => sendResponse({ ok: false, error: 'server' }));
    return true; // keep the channel open for the async reply
  });
}
