export type Mode = 'flip' | 'type' | 'choice' | 'listen';
export interface Deck { id: string; name: string; is_default: number; updated_at: number; deleted_at: number | null; seq: number }
export interface Card {
  id: string; deck_id: string; word: string; lemma: string; meaning_vi: string; ipa: string; example: string;
  source_sentence: string; sentence_vi?: string; source_url: string; tags: string; meaning_source: string; updated_at: number; deleted_at: number | null; seq: number;
}
export interface ReviewState {
  card_id: string; state: number; due_at: number; last_review_at: number | null; stability: number; difficulty: number;
  reps: number; lapses: number; updated_at: number; seq: number;
}
export interface ReviewLog { id: string; card_id: string; rating: number; mode: string; reviewed_at: number; seq: number }
export type SyncTable = 'decks' | 'cards' | 'review_states' | 'review_logs';
export interface SyncItem { table: SyncTable; row: Record<string, unknown> }
export type ApiError = 'auth' | 'offline' | 'limit' | 'server' | 'gone';
export type Reply<T> = { ok: true; data: T } | { ok: false; error: ApiError };
