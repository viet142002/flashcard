import { fold, hasAccent } from './answer';
import { MAX_ROWS, type ImportRow } from './transfer';
import type { Card, Deck, ReviewState, SyncTable, Mode } from '../types';
import type { Db } from './db';
import { schedule, type Rating } from './schedule';

export interface CardFilter { deckId?: string; tag?: string; query?: string; status?: 'new' | 'learning' | 'due' | 'lapsed' }
export interface DeckWithCount extends Deck { count: number }
// What it takes to take one rating back.
export interface ReviewUndo { prev: ReviewState; logId: string }
export type DeckDeletion = { moveTo: string } | { deleteCards: true };

export type OnDuplicate = 'skip' | 'merge' | 'new';
export interface ImportReport { created: number; merged: number; skipped: number; errors: { line: number; reason: string }[] }

export const parseMeanings = (json: string): string[] => {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
};
export const parseTags = (tags: string): string[] => [...new Set(tags.split(',').map((t) => t.trim()).filter(Boolean))];

// FR-32: a card with this tag is known: not reviewed, not marked on pages. Same tag as api/src/known.ts.
export const KNOWN_TAG = 'đã thuộc';
export const isKnown = (c: { tags: string }): boolean => parseTags(c.tags).includes(KNOWN_TAG);
export const withKnown = (tags: string, known: boolean): string =>
  [...parseTags(tags).filter((t) => t !== KNOWN_TAG), ...(known ? [KNOWN_TAG] : [])].join(', ');

// Limits mirror what the API accepts; anything longer would be rejected by /sync/push and block the whole batch.
export function validateCard(c: Pick<Card, 'word' | 'lemma' | 'meaning_vi' | 'ipa' | 'example' | 'source_sentence' | 'sentence_vi' | 'source_url' | 'tags' | 'meaning_source'>): string | null {
  if (!c.word.trim() || c.word.length > 64) return 'Từ phải có từ 1 đến 64 ký tự.';
  if (c.lemma.length > 64) return 'Dạng gốc của từ tối đa 64 ký tự.';
  const meanings = parseMeanings(c.meaning_vi);
  if (!meanings.length || meanings.some((m) => !m.trim()) || c.meaning_vi.length > 2000) return 'Cần ít nhất một nghĩa, tổng độ dài tối đa 2000 ký tự.';
  if (c.ipa.length > 200) return 'Phiên âm tối đa 200 ký tự.';
  if (c.example.length > 2000 || c.source_sentence.length > 2000 || (c.sentence_vi?.length ?? 0) > 2000) return 'Ví dụ và câu gốc tối đa 2000 ký tự.';
  if (c.source_url.length > 2048) return 'Link trang tối đa 2048 ký tự.';
  if (c.tags.length > 500) return 'Tag tối đa 500 ký tự.';
  if (c.meaning_source.length > 32) return 'Nguồn nghĩa tối đa 32 ký tự.';
  return null;
}

// The old meanings plus the new ones it does not have yet.
const mergeMeanings = (old: Card, added: string[]): string[] => {
  const out = parseMeanings(old.meaning_vi);
  const have = new Set(out.map((m) => m.toLowerCase()));
  for (const m of added.map((x) => x.trim()).filter(Boolean)) {
    if (!have.has(m.toLowerCase())) { out.push(m); have.add(m.toLowerCase()); }
  }
  return out;
};

const checkDeckName = (name: string) => { if (!name.trim() || name.length > 200) throw new Error('Tên bộ phải có từ 1 đến 200 ký tự.'); };

export function createStore(db: Db, o: { now(): number; uuid(): string }) {
  const all = [db.cards, db.decks, db.reviewStates, db.outbox];
  // Never go backwards: a newer version must always carry a larger updated_at than the one it replaces.
  const bump = (prev: number) => Math.max(o.now(), prev + 1);

  async function enqueue(table: SyncTable, id: string, row: object) {
    const last = (await db.outbox.orderBy('at').last())?.at ?? 0;
    await db.outbox.put({ table, id, row: { ...row }, at: Math.max(o.now(), last + 1) });
  }
  const writeCard = async (c: Card) => { await db.cards.put(c); await enqueue('cards', c.id, c); };
  async function addNewState(cardId: string, now: number) {
    const state: ReviewState = { card_id: cardId, state: 0, due_at: now, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: now, seq: 0 };
    await db.reviewStates.put(state);
    await enqueue('review_states', cardId, state);
  }
  const writeDeck = async (d: Deck) => { await db.decks.put(d); await enqueue('decks', d.id, d); };

  async function rewriteTags(tag: string, change: (tags: string[]) => string[]): Promise<void> {
    await db.transaction('rw', all, async () => {
      for (const c of await db.cards.filter((x) => parseTags(x.tags).includes(tag)).toArray()) {
        const tags = change(parseTags(c.tags)).join(', ');
        if (tags.length > 500) throw new Error('Tag tối đa 500 ký tự.'); // throwing aborts the whole transaction
        await writeCard({ ...c, tags, updated_at: bump(c.updated_at) });
      }
    });
  }

  return {
    // One rating: new schedule plus an append-only log, both queued for the server. False when the card is gone.
    async recordReview(cardId: string, rating: Rating, mode: Mode = 'flip'): Promise<ReviewUndo | false> {
      const retention = (await db.meta.get('retention'))?.value as number | undefined;
      return db.transaction('rw', [...all, db.reviewLogs], async () => {
        const card = await db.cards.get(cardId);
        if (!card || card.deleted_at !== null) return false;
        const now = o.now();
        const prev = (await db.reviewStates.get(cardId)) ??
          { card_id: cardId, state: 0, due_at: now, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 0, seq: 0 };
        const next = { ...schedule(prev, rating, now, retention), updated_at: bump(prev.updated_at) };
        await db.reviewStates.put(next);
        await enqueue('review_states', cardId, next);
        const log = { id: o.uuid(), card_id: cardId, rating, mode, reviewed_at: now, seq: 0 };
        await db.reviewLogs.put(log);
        await enqueue('review_logs', log.id, log);
        return { prev, logId: log.id };
      });
    },

    // The old schedule goes back as a newer version so it wins the sync. The log is dropped here;
    // one that already reached the server stays in its history (logs are append-only there).
    async undoReview({ prev, logId }: ReviewUndo): Promise<void> {
      await db.transaction('rw', [...all, db.reviewLogs], async () => {
        const current = await db.reviewStates.get(prev.card_id);
        const restored = { ...prev, updated_at: bump(current?.updated_at ?? prev.updated_at) };
        await db.reviewStates.put(restored);
        await enqueue('review_states', prev.card_id, restored);
        await db.reviewLogs.delete(logId);
        await db.outbox.delete(['review_logs', logId]);
      });
    },

    async listCards(f: CardFilter): Promise<Card[]> {
      const now = o.now();
      const states = new Map((await db.reviewStates.toArray()).map((s) => [s.card_id, s]));
      // A query typed without accents matches any accents; with accents it must match them.
      const typed = f.query?.trim() ?? '';
      const simplify = hasAccent(typed) ? (s: string) => s.normalize('NFC').toLowerCase() : fold;
      const q = simplify(typed);
      const rows = await db.cards.filter((c) => c.deleted_at === null).toArray();
      return rows.filter((c) => {
        if (f.deckId && c.deck_id !== f.deckId) return false;
        if (f.tag && !parseTags(c.tags).includes(f.tag)) return false;
        if (q && !(simplify(c.word).includes(q) || parseMeanings(c.meaning_vi).some((m) => simplify(m).includes(q)))) return false;
        if (f.status === 'lapsed') return (states.get(c.id)?.lapses ?? 0) > 0;
        if (f.status) {
          if (isKnown(c)) return false;
          const s = states.get(c.id);
          const reps = s?.reps ?? 0;
          const status = reps === 0 ? 'new' : (s!.due_at <= now ? 'due' : 'learning');
          if (status !== f.status) return false;
        }
        return true;
      }).sort((a, b) => b.updated_at - a.updated_at);
    },

    getCard: (id: string) => db.cards.get(id),
    getState: (cardId: string) => db.reviewStates.get(cardId),
    async statesById(): Promise<Map<string, ReviewState>> { return new Map((await db.reviewStates.toArray()).map((s) => [s.card_id, s])); },

    async saveCard(c: Card): Promise<Card> {
      const error = validateCard(c);
      if (error) throw new Error(error);
      return db.transaction('rw', all, async () => {
        const saved = { ...c, updated_at: bump((await db.cards.get(c.id))?.updated_at ?? 0) };
        await writeCard(saved);
        return saved;
      });
    },

    async deleteCards(ids: string[]): Promise<void> {
      await db.transaction('rw', all, async () => {
        for (const id of ids) {
          const c = await db.cards.get(id);
          if (!c || c.deleted_at !== null) continue;
          const at = bump(c.updated_at);
          await writeCard({ ...c, deleted_at: at, updated_at: at });
        }
      });
    },

    async restoreCards(ids: string[]): Promise<void> {
      await db.transaction('rw', all, async () => {
        for (const id of ids) {
          const c = await db.cards.get(id);
          if (c && c.deleted_at !== null) await writeCard({ ...c, deleted_at: null, updated_at: bump(c.updated_at) });
        }
      });
    },

    async moveCards(ids: string[], deckId: string): Promise<void> {
      await db.transaction('rw', all, async () => {
        if (!(await db.decks.get(deckId))) throw new Error('Không tìm thấy bộ đích.');
        for (const id of ids) {
          const c = await db.cards.get(id);
          if (c) await writeCard({ ...c, deck_id: deckId, updated_at: bump(c.updated_at) });
        }
      });
    },

    async createCard(i: { deckId: string; word: string; meanings: string[]; ipa: string; example: string; lemma?: string; sourceSentence?: string; sentenceVi?: string; sourceUrl?: string; meaningSource?: string }): Promise<Card> {
      const now = o.now();
      const word = i.word.trim();
      const card: Card = {
        id: o.uuid(), deck_id: i.deckId, word, lemma: (i.lemma || word).toLowerCase(), meaning_vi: JSON.stringify(i.meanings.map((m) => m.trim()).filter(Boolean)),
        ipa: i.ipa, example: i.example, source_sentence: i.sourceSentence ?? '', ...(i.sentenceVi ? { sentence_vi: i.sentenceVi } : {}), source_url: i.sourceUrl ?? '', tags: '', meaning_source: i.meaningSource ?? 'manual', updated_at: now, deleted_at: null, seq: 0,
      };
      const error = validateCard(card);
      if (error) throw new Error(error);
      return db.transaction('rw', all, async () => {
        const deck = await db.decks.get(i.deckId);
        if (!deck || deck.deleted_at !== null) throw new Error('Không tìm thấy bộ thẻ.');
        await writeCard(card);
        await addNewState(card.id, now);
        return card;
      });
    },

    // The newest card with the same word or base form, in any deck (FR-07).
    async findDuplicate(word: string, lemma = word): Promise<Card | undefined> {
      const keys = new Set([word, lemma].map((k) => k.trim().toLowerCase()).filter(Boolean));
      const same = await db.cards.filter((c) => c.deleted_at === null && (keys.has(c.lemma.toLowerCase()) || keys.has(c.word.toLowerCase()))).toArray();
      return same.sort((a, b) => b.updated_at - a.updated_at)[0];
    },

    async addMeanings(id: string, meanings: string[]): Promise<void> {
      await db.transaction('rw', all, async () => {
        const old = await db.cards.get(id);
        if (!old || old.deleted_at !== null) throw new Error('Không tìm thấy thẻ cũ.');
        const next = { ...old, meaning_vi: JSON.stringify(mergeMeanings(old, meanings)), updated_at: bump(old.updated_at) };
        const error = validateCard(next);
        if (error) throw new Error(error);
        await writeCard(next);
      });
    },

    // Valid rows are written even when others fail; the report names each rejected line.
    async importCards(rows: ImportRow[], opts: { deckId: string; onDuplicate: OnDuplicate; source?: 'bo-san' }): Promise<ImportReport> {
      if (rows.length > MAX_ROWS) throw new Error('Mỗi lần nhập tối đa 1.000 dòng.');
      return db.transaction('rw', all, async () => {
        const deck = await db.decks.get(opts.deckId);
        if (!deck || deck.deleted_at !== null) throw new Error('Không tìm thấy bộ thẻ.');
        const report: ImportReport = { created: 0, merged: 0, skipped: 0, errors: [] };
        const known = new Map<string, Card>();
        const remember = (c: Card) => { for (const k of [c.word, c.lemma]) known.set(k.trim().toLowerCase(), c); };
        // Oldest first, so the most recently updated card wins the key.
        (await db.cards.filter((c) => c.deleted_at === null).toArray()).sort((a, b) => a.updated_at - b.updated_at).forEach(remember);
        for (const r of rows) {
          const now = o.now();
          const word = r.word.trim();
          const card: Card = {
            id: o.uuid(), deck_id: deck.id, word, lemma: word.toLowerCase(), meaning_vi: JSON.stringify(r.meanings), ipa: r.ipa, example: r.example,
            source_sentence: r.source_sentence, sentence_vi: r.sentence_vi, source_url: r.source_url, tags: r.tags, meaning_source: opts.source ?? 'import', updated_at: now, deleted_at: null, seq: 0,
          };
          const error = validateCard(card);
          if (error) { report.errors.push({ line: r.line, reason: error }); continue; }
          const old = opts.onDuplicate === 'new' ? undefined : known.get(card.lemma);
          if (!old) {
            await writeCard(card);
            await addNewState(card.id, now);
            remember(card);
            report.created++;
            continue;
          }
          const merged = opts.onDuplicate === 'merge' ? mergeMeanings(old, r.meanings) : [];
          if (merged.length <= parseMeanings(old.meaning_vi).length) { report.skipped++; continue; }
          const next = { ...old, meaning_vi: JSON.stringify(merged), updated_at: bump(old.updated_at) };
          const tooLong = validateCard(next);
          if (tooLong) { report.errors.push({ line: r.line, reason: tooLong }); continue; }
          await writeCard(next);
          remember(next);
          report.merged++;
        }
        return report;
      });
    },

    async listDecks(): Promise<DeckWithCount[]> {
      const counts = new Map<string, number>();
      for (const c of await db.cards.filter((x) => x.deleted_at === null).toArray()) counts.set(c.deck_id, (counts.get(c.deck_id) ?? 0) + 1);
      const decks = await db.decks.filter((d) => d.deleted_at === null).toArray();
      return decks.map((d) => ({ ...d, count: counts.get(d.id) ?? 0 })).sort((a, b) => b.is_default - a.is_default || a.name.localeCompare(b.name));
    },

    async createDeck(name: string): Promise<Deck> {
      checkDeckName(name);
      const deck: Deck = { id: o.uuid(), name: name.trim(), is_default: 0, updated_at: o.now(), deleted_at: null, seq: 0 };
      await db.transaction('rw', all, () => writeDeck(deck));
      return deck;
    },

    async renameDeck(id: string, name: string): Promise<void> {
      checkDeckName(name);
      await db.transaction('rw', all, async () => {
        const d = await db.decks.get(id);
        if (!d) throw new Error('Không tìm thấy bộ thẻ.');
        await writeDeck({ ...d, name: name.trim(), updated_at: bump(d.updated_at) });
      });
    },

    async deleteDeck(id: string, mode?: DeckDeletion): Promise<void> {
      await db.transaction('rw', all, async () => {
        const d = await db.decks.get(id);
        if (!d || d.deleted_at !== null) throw new Error('Không tìm thấy bộ thẻ.');
        if (d.is_default) throw new Error('Không xoá được bộ mặc định.');
        const cards = await db.cards.filter((c) => c.deck_id === id && c.deleted_at === null).toArray();
        if (cards.length) {
          if (!mode) throw new Error('Bộ còn thẻ: chọn chuyển thẻ sang bộ khác hoặc xoá cả thẻ.');
          if ('moveTo' in mode) {
            const dest = await db.decks.get(mode.moveTo);
            if (!dest || dest.deleted_at !== null || dest.id === id) throw new Error('Bộ đích không hợp lệ.');
            for (const c of cards) await writeCard({ ...c, deck_id: dest.id, updated_at: bump(c.updated_at) });
          } else {
            for (const c of cards) { const at = bump(c.updated_at); await writeCard({ ...c, deleted_at: at, updated_at: at }); }
          }
        }
        const at = bump(d.updated_at);
        await writeDeck({ ...d, deleted_at: at, updated_at: at });
      });
    },

    async listTags(): Promise<{ tag: string; count: number }[]> {
      const counts = new Map<string, number>();
      for (const c of await db.cards.filter((x) => x.deleted_at === null).toArray()) for (const t of parseTags(c.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
      return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag));
    },

    async renameTag(from: string, to: string): Promise<void> {
      const target = to.trim();
      if (!target || target.includes(',') || target.length > 64) throw new Error('Tag phải có từ 1 đến 64 ký tự và không chứa dấu phẩy.');
      await rewriteTags(from, (tags) => [...new Set(tags.map((t) => (t === from ? target : t)))]);
    },

    async deleteTag(tag: string): Promise<void> {
      await rewriteTags(tag, (tags) => tags.filter((t) => t !== tag));
    },

  };
}

export type Store = ReturnType<typeof createStore>;
