import type { Reply, SyncItem } from '../types';

export interface Summary { due: number; aiRemaining: number; aiLimit?: number; recent: { id: string; word: string; meaning_vi: string; updated_at: number }[] }
export interface DictEntry { pos: string; ipa: string; meanings: string[]; examples: string[] }
export interface AiResult { index: number; meaning_vi: string; note: string; sentence_vi: string }
export interface LookupResult { lemma: string; found: boolean; ipa: string; entries: DictEntry[]; ai?: AiResult | null }

export interface ArticleRow { id: string; url: string; source: string; topic: string; title: string; author: string; summary: string; words: number; published_at: number; image_url: string }
export interface ArticleFull extends ArticleRow { content_html: string }

export interface Member { email: string; registered: boolean; aiLimit: number; used: number; blocked: boolean; admin: boolean }
export interface Share { id: string; deck_id: string; name: string; count: number }
export interface SharedDeck { name: string; cards: { word: string; meanings: string[]; ipa: string; example: string }[] }

export interface Api {
  lookupAi(word: string, sentence: string): Promise<Reply<AiResult & { remaining: number }>>;
  translate(sentence: string): Promise<Reply<{ sentence_vi: string; remaining: number }>>;
  listArticles(topic?: string, before?: { published_at: number; id: string }): Promise<Reply<{ articles: ArticleRow[] }>>;
  getArticle(id: string): Promise<Reply<ArticleFull>>; // 'gone' once the server has cleared it
  createShare(deckId: string): Promise<Reply<{ id: string; count: number }>>;
  listShares(): Promise<Reply<{ shares: Share[] }>>;
  getShare(id: string): Promise<Reply<SharedDeck>>;
  deleteShare(id: string): Promise<Reply<unknown>>;
  login(idToken: string): Promise<Reply<{ token: string; user: { id: string; email: string } }>>;
  lookup(word: string, sentence?: string): Promise<Reply<LookupResult>>;
  push(changes: SyncItem[]): Promise<Reply<{ seq: number; applied: number; ignored: number }>>;
  pull(since: number): Promise<Reply<{ seq: number; items: SyncItem[]; more: boolean; newPerDay?: number; userId?: string }>>;
  saveSettings(s: { newPerDay: number }): Promise<Reply<unknown>>;
  deleteAccount(): Promise<Reply<unknown>>;
  summary(): Promise<Reply<Summary>>;
  reminderKey(): Promise<Reply<{ key: string }>>;
  saveReminder(r: { endpoint: string; minute: number; tz: number }): Promise<Reply<unknown>>;
  deleteReminder(endpoint: string): Promise<Reply<unknown>>;
  listMembers(): Promise<Reply<{ members: Member[]; ai: { used: number; capacity: number } }>>; // 'auth' for anyone but an admin
  saveMember(m: { email: string; aiLimit?: number; blocked?: boolean }): Promise<Reply<unknown>>;
}

export function createApi(o: { baseUrl: string; getToken(): string | null; fetch?: typeof fetch }): Api {
  const doFetch = o.fetch ?? fetch.bind(globalThis);

  async function call<T>(path: string, init: { method: string; body?: unknown }, auth = true): Promise<Reply<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = auth ? o.getToken() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    let res: Response;
    try {
      res = await doFetch(o.baseUrl + path, { method: init.method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    } catch {
      return { ok: false, error: 'offline' };
    }
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'auth' };
    if (res.status === 404) return { ok: false, error: 'gone' };
    if (res.status === 429) return { ok: false, error: 'limit' };
    if (!res.ok) return { ok: false, error: 'server' };
    try {
      return { ok: true, data: (await res.json()) as T };
    } catch {
      return { ok: false, error: 'server' };
    }
  }

  return {
    listArticles: (topic, before) => {
      const query = new URLSearchParams({ ...(topic ? { topic } : {}), ...(before ? { before: String(before.published_at), beforeId: before.id } : {}) }).toString();
      return call(query ? `/articles?${query}` : '/articles', { method: 'GET' });
    },
    getArticle: (id) => call(`/articles/${encodeURIComponent(id)}`, { method: 'GET' }),
    lookupAi: (word, sentence) => call('/lookup/ai', { method: 'POST', body: { word, sentence } }),
    translate: (sentence) => call('/translate', { method: 'POST', body: { sentence } }),
    login: (idToken) => call('/auth/google', { method: 'POST', body: { idToken } }, false),
    lookup: (word, sentence) => call('/lookup', { method: 'POST', body: sentence === undefined ? { word } : { word, sentence } }),
    push: (changes) => call('/sync/push', { method: 'POST', body: { changes } }),
    pull: (since) => call(`/sync/pull?since=${since}`, { method: 'GET' }),
    saveSettings: (s) => call('/me/settings', { method: 'POST', body: s }),
    deleteAccount: () => call('/me', { method: 'DELETE' }),
    createShare: (deckId) => call('/shares', { method: 'POST', body: { deckId } }),
    listShares: () => call('/shares', { method: 'GET' }),
    getShare: (id) => call(`/shares/${encodeURIComponent(id)}`, { method: 'GET' }),
    deleteShare: (id) => call(`/shares/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    summary: () => call('/me/summary', { method: 'GET' }),
    reminderKey: () => call('/me/reminder/key', { method: 'GET' }),
    saveReminder: (r) => call('/me/reminder', { method: 'POST', body: r }),
    deleteReminder: (endpoint) => call('/me/reminder', { method: 'DELETE', body: { endpoint } }),
    listMembers: () => call('/admin/members', { method: 'GET' }),
    saveMember: (m) => call('/admin/members', { method: 'POST', body: m }),
  };
}
