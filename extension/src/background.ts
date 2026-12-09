import { config } from './config';
import { createApi, type Api } from './lib/api';
import { buildGoogleAuthUrl, parseIdToken } from './lib/auth';
import type { Msg } from './messages';
import type { Deck, Reply, SyncItem } from './types';

export interface BackgroundDeps {
  storage: { get(k: string): Promise<unknown>; set(o: Record<string, unknown>): Promise<void>; remove(k: string): Promise<void> };
  api: Api;
  launchAuth(url: string): Promise<string>;
  redirectUri: string;
  clientId: string;
  newNonce(): string;
}

const MAX_PULL_PAGES = 20;

export function createBackground(d: BackgroundDeps): (msg: Msg) => Promise<Reply<unknown>> {
  const fail = (error: 'auth' | 'offline' | 'limit' | 'server'): Reply<never> => ({ ok: false, error });
  const signedOut = async () => { await d.storage.remove('token'); await d.storage.remove('email'); };

  // An expired session must be forgotten, or every later call keeps failing with 401.
  async function guard<T>(call: Promise<Reply<T>>): Promise<Reply<T>> {
    const r = await call;
    if (!r.ok && r.error === 'auth') await signedOut();
    return r;
  }

  async function signIn(): Promise<Reply<unknown>> {
    let idToken: string | null;
    try {
      idToken = parseIdToken(await d.launchAuth(buildGoogleAuthUrl({ clientId: d.clientId, redirectUri: d.redirectUri, nonce: d.newNonce() })));
    } catch {
      return fail('auth');
    }
    if (!idToken) return fail('auth');
    const r = await d.api.login(idToken);
    if (!r.ok) return r;
    await d.storage.set({ token: r.data.token, email: r.data.user.email });
    await d.storage.remove('decks'); await d.storage.remove('deckSeq'); // cache belongs to the previous account
    return { ok: true, data: { email: r.data.user.email } };
  }

  async function decks(): Promise<Reply<Deck[]>> {
    let since = ((await d.storage.get('deckSeq')) as number | undefined) ?? 0;
    const known = new Map<string, Deck>(((await d.storage.get('decks')) as Deck[] | undefined ?? []).map((x) => [x.id, x]));
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      const r = await guard(d.api.pull(since));
      if (!r.ok) return r;
      for (const item of r.data.items as SyncItem[]) {
        if (item.table !== 'decks') continue;
        const row = item.row as { id: string; name: string; is_default: number; deleted_at: number | null };
        if (row.deleted_at) known.delete(row.id);
        else known.set(row.id, { id: row.id, name: row.name, is_default: row.is_default });
      }
      since = r.data.seq;
      if (!r.data.more) break;
    }
    const list = [...known.values()].sort((a, b) => b.is_default - a.is_default || a.name.localeCompare(b.name));
    await d.storage.set({ decks: list, deckSeq: since });
    return { ok: true, data: list };
  }

  return async (msg) => {
    switch (msg?.type) {
      case 'session': {
        const token = await d.storage.get('token');
        return { ok: true, data: token ? { signedIn: true, email: await d.storage.get('email') } : { signedIn: false } };
      }
      case 'signIn': return signIn();
      case 'signOut':
        await signedOut(); await d.storage.remove('decks'); await d.storage.remove('deckSeq');
        return { ok: true, data: null };
      case 'lookup': return guard(d.api.lookup(msg.word, msg.sentence));
      case 'lookupAi': return guard(d.api.lookupAi(msg.word, msg.sentence));
      case 'summary': return guard(d.api.summary());
      case 'save': return guard(d.api.push(msg.changes));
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
  });
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    handle(msg).then(sendResponse, () => sendResponse({ ok: false, error: 'server' }));
    return true; // keep the channel open for the async reply
  });
}
