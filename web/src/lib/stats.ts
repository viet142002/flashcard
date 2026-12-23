import { isKnown } from './store';
import type { Db } from './db';

const WEEKS = 12;
const RECENT_DAYS = 30;

export interface Stats {
  retention: { percent: number; reviews: number } | null; // last 30 days, first sight of a card not counted
  days: { at: number; count: number }[]; // 12 calendar weeks from a Monday up to today
  forecast: { at: number; count: number }[]; // today (with anything overdue) and the six days after
  leeches: { id: string; word: string; lapses: number }[];
}

const dayStart = (ms: number, offset = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime(); };

export async function loadStats(db: Db, now: number): Promise<Stats> {
  const cards = new Map((await db.cards.filter((c) => c.deleted_at === null).toArray()).map((c) => [c.id, c]));
  const states = (await db.reviewStates.toArray()).filter((s) => cards.has(s.card_id));
  const logs = (await db.reviewLogs.toArray()).sort((a, b) => a.reviewed_at - b.reviewed_at);

  const seen = new Set<string>();
  const perDay = new Map<number, number>();
  const since = dayStart(now, 1 - RECENT_DAYS);
  let reviews = 0, remembered = 0;
  for (const l of logs) {
    const day = dayStart(l.reviewed_at);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
    if (seen.has(l.card_id) && l.reviewed_at >= since) { reviews++; if (l.rating > 1) remembered++; }
    seen.add(l.card_id);
  }

  const sinceMonday = (new Date(now).getDay() + 6) % 7;
  const length = (WEEKS - 1) * 7 + sinceMonday + 1;
  const days = Array.from({ length }, (_, i) => { const at = dayStart(now, i - length + 1); return { at, count: perDay.get(at) ?? 0 }; });

  const forecast = Array.from({ length: 7 }, (_, i) => {
    const from = i ? dayStart(now, i) : -Infinity, to = dayStart(now, i + 1);
    return { at: dayStart(now, i), count: states.filter((s) => !isKnown(cards.get(s.card_id)!) && s.reps > 0 && s.due_at >= from && s.due_at < to).length };
  });

  const leeches = states.filter((s) => s.lapses > 0)
    .map((s) => ({ id: s.card_id, word: cards.get(s.card_id)!.word, lapses: s.lapses }))
    .sort((a, b) => b.lapses - a.lapses || a.word.localeCompare(b.word)).slice(0, 5);

  return { retention: reviews ? { percent: Math.round((remembered / reviews) * 100), reviews } : null, days, forecast, leeches };
}
