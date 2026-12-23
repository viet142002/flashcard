import { createEmptyCard, fsrs, generatorParameters, type Card as FsrsCard } from 'ts-fsrs';
import type { ReviewState } from '../types';

export type Rating = 1 | 2 | 3 | 4;
const DAY = 86_400_000;

// How far away the next review would be, in words short enough for a rating button.
export function intervalLabel(ms: number): string {
  const days = Math.max(1, Math.round(ms / DAY));
  if (days < 30) return `${days} ngày`;
  return days < 365 ? `${Math.round(days / 30)} tháng` : `${Math.round(days / 365)} năm`;
}

// FR-31: the share of cards the learner wants to still know when they come back. Higher means shorter intervals.
export const RETENTIONS = [0.85, 0.9, 0.95] as const;
export const DEFAULT_RETENTION = 0.9;

// No in-day learning steps: they need a step counter the schema does not store, and without it a card repeats step one forever.
const engines = new Map<number, ReturnType<typeof fsrs>>(RETENTIONS.map((r) => [r, fsrs(generatorParameters({ request_retention: r, enable_short_term: false, enable_fuzz: false }))]));

export function schedule(prev: ReviewState, rating: Rating, nowMs: number, retention: number = DEFAULT_RETENTION): ReviewState {
  const engine = engines.get(retention) ?? engines.get(DEFAULT_RETENTION)!;
  const at = Math.max(nowMs, prev.last_review_at ?? 0); // the library throws if the clock went backwards
  // The library throws on an impossible memory state; such a row (e.g. pushed without difficulty) starts over instead of sticking forever.
  const seen = prev.reps > 0 && prev.stability > 0 && prev.last_review_at !== null
    && prev.difficulty >= 1 && prev.difficulty <= 10 && [0, 1, 2, 3].includes(prev.state);
  const card: FsrsCard = seen
    ? {
        ...createEmptyCard(new Date(at)),
        due: new Date(prev.due_at), stability: prev.stability, difficulty: prev.difficulty, reps: prev.reps, lapses: prev.lapses,
        state: prev.state as FsrsCard['state'], last_review: new Date(prev.last_review_at!),
        scheduled_days: Math.max(0, Math.round((prev.due_at - prev.last_review_at!) / DAY)),
      }
    : createEmptyCard(new Date(at));
  const next = engine.next(card, new Date(at), rating).card;
  return {
    ...prev,
    state: next.state,
    due_at: next.due.getTime(),
    last_review_at: at,
    stability: next.stability,
    difficulty: next.difficulty,
    reps: prev.reps + 1,
    lapses: seen ? next.lapses : prev.lapses,
    updated_at: nowMs,
  };
}

export function dueLabel(state: { reps: number; due_at: number } | undefined, now: number): string {
  if (!state || state.reps === 0) return 'Mới';
  return state.due_at <= now ? 'Đến hạn' : `Ôn tới ${new Date(state.due_at).toLocaleDateString('vi-VN')}`;
}
