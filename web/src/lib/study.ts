import { distinctMeanings, splitWord } from './answer';
import type { Card } from '../types';
import type { Db } from './db';

export const NEW_PER_DAY = 20;

// "Day" always means the device's calendar day, so everything goes through local-time Date parts, never UTC maths.
const dayStart = (ms: number, offset = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime(); };

export function streakDays(reviewedAt: number[], nowMs: number): number {
  const days = new Set(reviewedAt.map((t) => dayStart(t)));
  let offset = days.has(dayStart(nowMs)) ? 0 : -1; // today not studied yet does not break the chain
  let count = 0;
  while (days.has(dayStart(nowMs, offset))) { count++; offset--; }
  return count;
}

export interface TodayPlan {
  queue: string[];
  reviews: number;
  fresh: number;
  totalCards: number;
  byDeck: { deckId: string; name: string; count: number }[];
  nextDueAt: number | null;
  streak: number;
  choiceReady: boolean;
  hero: { sentence: string; word: string } | null; // the first queued card whose own sentence holds its word
  week: boolean[]; // the last seven days, oldest first: was anything reviewed
}

// `match` narrows the queue to one deck or tag; the daily new-card allowance stays shared.
export async function todayPlan(db: Db, nowMs: number, match: (c: Card) => boolean = () => true): Promise<TodayPlan> {
  const today = dayStart(nowMs);
  const tomorrow = dayStart(nowMs, 1);
  const cards = await db.cards.filter((c) => c.deleted_at === null).toArray();
  const states = new Map((await db.reviewStates.toArray()).map((s) => [s.card_id, s]));
  const logs = await db.reviewLogs.toArray();

  const due = cards
    .filter(match)
    .map((c) => ({ c, s: states.get(c.id) }))
    .filter(({ s }) => s && s.reps > 0 && s.due_at < tomorrow)
    .sort((a, b) => a.s!.due_at - b.s!.due_at)
    .map(({ c }) => c);

  // A card counts against today's allowance when its very first review happened today (this holds across synced devices).
  const first = new Map<string, number>();
  for (const l of logs) first.set(l.card_id, Math.min(l.reviewed_at, first.get(l.card_id) ?? Infinity));
  const introduced = [...first.values()].filter((t) => t >= today && t < tomorrow).length;

  const perDay = ((await db.meta.get('newPerDay'))?.value as number | undefined) ?? NEW_PER_DAY;
  const fresh = cards
    .filter((c) => match(c) && (states.get(c.id)?.reps ?? 0) === 0)
    // Words the user saved come before those of a ready-made set, or 750 of them would stand in the way.
    .sort((a, b) => Number(a.meaning_source === 'bo-san') - Number(b.meaning_source === 'bo-san') || a.updated_at - b.updated_at)
    .slice(0, Math.max(0, perDay - introduced));

  const queued = [...due, ...fresh];
  const names = new Map((await db.decks.toArray()).map((d) => [d.id, d.name]));
  const perDeck = new Map<string, number>();
  for (const c of queued) perDeck.set(c.deck_id, (perDeck.get(c.deck_id) ?? 0) + 1);

  const later = cards.map((c) => states.get(c.id)).filter((s) => s && s.reps > 0 && s.due_at >= tomorrow).map((s) => s!.due_at);

  const sentenceOf = queued
    .map((c) => ({ word: c.word, sentence: [c.source_sentence, c.example].find((t) => splitWord(t, c.word).some((p) => p.hit)) }))
    .find((h) => h.sentence);
  const studied = new Set(logs.map((l) => dayStart(l.reviewed_at)));

  return {
    hero: sentenceOf ? { sentence: sentenceOf.sentence!, word: sentenceOf.word } : null,
    week: Array.from({ length: 7 }, (_, i) => studied.has(dayStart(nowMs, i - 6))),
    queue: queued.map((c) => c.id),
    reviews: due.length,
    fresh: fresh.length,
    totalCards: cards.length,
    byDeck: [...perDeck].map(([deckId, count]) => ({ deckId, name: names.get(deckId) ?? '', count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    nextDueAt: later.length ? Math.min(...later) : null,
    streak: streakDays(logs.map((l) => l.reviewed_at), nowMs),
    choiceReady: distinctMeanings(cards) >= 4,
  };
}
