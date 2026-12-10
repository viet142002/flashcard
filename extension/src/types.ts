export interface Settings { mode: 'click' | 'auto'; delayMs: number; defaultDeckId: string | null; disabledHosts: string[]; voiceURI: string; rate: number }
export interface DictEntry { pos: string; ipa: string; meanings: string[]; examples: string[] }
export interface AiResult { index: number; meaning_vi: string; note: string; sentence_vi?: string; example_vi?: string; model: string }
export interface LookupResult { lemma: string; found: boolean; ipa: string; entries: DictEntry[]; ai: AiResult | null }
export interface Deck { id: string; name: string; is_default: number }
export interface Summary { due: number; aiRemaining: number; recent: { id: string; word: string; meaning_vi: string; updated_at: number }[] }
export type SyncItem = { table: 'decks' | 'cards' | 'review_states' | 'review_logs'; row: Record<string, unknown> };
export type ApiError = 'auth' | 'offline' | 'limit' | 'server';
export type Reply<T> = { ok: true; data: T } | { ok: false; error: ApiError };
export interface PickedText { text: string; words: number; rect: { left: number; top: number; right: number; bottom: number } }
