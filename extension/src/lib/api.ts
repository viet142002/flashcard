import type { AiResult, Deck, LookupResult, Reply, SavedWord, Summary, SyncItem } from '../types';

export interface Api {
  login(idToken: string): Promise<Reply<{ token: string; user: { id: string; email: string } }>>;
  lookup(word: string, sentence?: string): Promise<Reply<LookupResult>>;
  lookupAi(word: string, sentence: string): Promise<Reply<AiResult & { remaining: number }>>;
  push(changes: SyncItem[]): Promise<Reply<{ seq: number; applied: number; ignored: number }>>;
  decks(): Promise<Reply<{ decks: Deck[] }>>;
  words(): Promise<Reply<{ words: SavedWord[] }>>;
  markKnown(id: string, known: boolean): Promise<Reply<unknown>>;
  summary(): Promise<Reply<Summary>>;
}

export function createApi(o: { baseUrl: string; getToken(): Promise<string | null>; fetch?: typeof fetch }): Api {
  const doFetch = o.fetch ?? fetch;

  async function call<T>(path: string, init: { method: string; body?: unknown }, auth = true): Promise<Reply<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = await o.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    let res: Response;
    try {
      res = await doFetch(o.baseUrl + path, { method: init.method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    } catch {
      return { ok: false, error: 'offline' };
    }
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'auth' };
    if (res.status === 429) return { ok: false, error: 'limit' };
    if (!res.ok) return { ok: false, error: 'server' };
    try {
      return { ok: true, data: (await res.json()) as T };
    } catch {
      return { ok: false, error: 'server' };
    }
  }

  return {
    login: (idToken) => call('/auth/google', { method: 'POST', body: { idToken } }, false),
    lookup: (word, sentence) => call('/lookup', { method: 'POST', body: { word, sentence } }),
    lookupAi: (word, sentence) => call('/lookup/ai', { method: 'POST', body: { word, sentence } }),
    push: (changes) => call('/sync/push', { method: 'POST', body: { changes } }),
    decks: () => call('/decks', { method: 'GET' }),
    words: () => call('/words', { method: 'GET' }),
    markKnown: (id, known) => call(`/words/${encodeURIComponent(id)}/known`, { method: 'POST', body: { known } }),
    summary: () => call(`/me/summary?tz=${new Date().getTimezoneOffset()}`, { method: 'GET' }),
  };
}
