import { config } from './config';
import { createApi, type Api } from './lib/api';
import { buildGoogleAuthUrl, idTokenNonce, parseIdToken } from './lib/auth';
import type { Msg } from './messages';
import type { Deck, Reply } from './types';

export interface BackgroundDeps {
  storage: { get(k: string): Promise<unknown>; set(o: Record<string, unknown>): Promise<void>; remove(k: string): Promise<void> };
  api: Api;
  launchAuth(url: string): Promise<string>;
  redirectUri: string;
  clientId: string;
  newNonce(): string;
}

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
    const nonce = d.newNonce();
    try {
      idToken = parseIdToken(await d.launchAuth(buildGoogleAuthUrl({ clientId: d.clientId, redirectUri: d.redirectUri, nonce })));
    } catch {
      return fail('auth');
    }
    if (!idToken || idTokenNonce(idToken) !== nonce) return fail('auth');
    const r = await d.api.login(idToken);
    if (!r.ok) return r;
    await d.storage.set({ token: r.data.token, email: r.data.user.email });
    return { ok: true, data: { email: r.data.user.email } };
  }

  async function decks(): Promise<Reply<Deck[]>> {
    const r = await guard(d.api.decks());
    if (!r.ok) return r;
    return { ok: true, data: r.data.decks.sort((a, b) => b.is_default - a.is_default || a.name.localeCompare(b.name)) };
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
