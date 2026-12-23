import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import type { SyncItem, SyncTable } from './types';

type F = { t: 'uuid' | 'str' | 'int' | 'num' | 'jsonArr'; opt?: boolean; nullable?: boolean; max?: number; keep?: boolean };
const uuid: F = { t: 'uuid' };
const int: F = { t: 'int' };
const str = (max: number, opt = true): F => ({ t: 'str', max, opt });

const SPEC: Record<SyncTable, Record<string, F>> = {
  decks: { id: uuid, name: str(200, false), updated_at: int, deleted_at: { t: 'int', nullable: true } },
  cards: {
    id: uuid, deck_id: uuid, word: str(64, false), lemma: str(64, false), meaning_vi: { t: 'jsonArr', max: 2000 },
    ipa: str(200), example: str(2000), source_sentence: str(2000), sentence_vi: { ...str(2000), keep: true }, source_url: str(2048), tags: str(500), meaning_source: str(32),
    updated_at: int, deleted_at: { t: 'int', nullable: true },
  },
  review_states: {
    card_id: uuid, state: { t: 'int', opt: true }, due_at: int, last_review_at: { t: 'int', nullable: true },
    stability: { t: 'num', opt: true }, difficulty: { t: 'num', opt: true }, reps: { t: 'int', opt: true }, lapses: { t: 'int', opt: true }, updated_at: int,
  },
  review_logs: { id: uuid, card_id: uuid, rating: int, mode: str(16, false), reviewed_at: int },
};
const PK: Record<SyncTable, string> = { decks: 'id', cards: 'id', review_states: 'card_id', review_logs: 'id' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(table: SyncTable, row: unknown): Record<string, string | number | null> | null {
  if (!row || typeof row !== 'object') return null;
  const out: Record<string, string | number | null> = {};
  for (const [col, f] of Object.entries(SPEC[table])) {
    const v = (row as Record<string, unknown>)[col];
    if (v === undefined || v === null) {
      if (f.keep) continue; // old clients do not send it: leave the stored value alone
      if (f.nullable) { out[col] = null; continue; }
      if (!f.opt) return null;
      out[col] = f.t === 'str' ? '' : 0;
      continue;
    }
    if (f.t === 'uuid' && !(typeof v === 'string' && UUID.test(v))) return null;
    if (f.t === 'int' && !Number.isInteger(v)) return null;
    if (f.t === 'num' && !(typeof v === 'number' && Number.isFinite(v))) return null;
    if (f.t === 'str' && !(typeof v === 'string' && v.length <= (f.max ?? 0) && (f.opt || v.trim()))) return null;
    if (f.t === 'jsonArr') {
      try {
        if (typeof v !== 'string' || v.length > (f.max ?? 0) || !Array.isArray(JSON.parse(v))) return null;
      } catch { return null; }
    }
    out[col] = v as string | number;
  }
  return out;
}

const MAX_BATCH = 20;
const bad = (c: { json: (b: unknown, s: 400 | 401 | 409) => Response }, error: string) => c.json({ error }, 400);

export const pushHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<{ changes?: unknown }>().catch(() => ({} as { changes?: unknown }));
  const raw = body.changes;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_BATCH) return bad(c, 'bad_batch');
  const items: { table: SyncTable; row: Record<string, string | number | null> }[] = [];
  for (const it of raw) {
    const table = (it as SyncItem | null)?.table;
    const row = table && Object.hasOwn(SPEC, table) ? clean(table, (it as SyncItem).row) : null;
    if (!table || !row) return bad(c, 'bad_item');
    items.push({ table, row });
  }

  const userId = c.get('userId');
  const db = c.env.DB;
  const rowsOf = (t: SyncTable) => items.filter((i) => i.table === t).map((i) => i.row);
  const batchDecks = new Set(rowsOf('decks').map((r) => r.id as string));
  const batchCards = new Set(rowsOf('cards').map((r) => r.id as string));
  const deckIds = [...new Set([...batchDecks, ...rowsOf('cards').map((r) => r.deck_id as string)])];
  const cardIds = [...new Set([...batchCards, ...rowsOf('review_states').map((r) => r.card_id as string), ...rowsOf('review_logs').map((r) => r.card_id as string)])];
  const marks = (n: number) => Array(Math.max(n, 1)).fill('?').join(',');

  const [who, decks, cards] = await db.batch<{ id: string; user_id?: string; is_default?: number }>([
    db.prepare('SELECT id FROM users WHERE id = ?').bind(userId),
    db.prepare(`SELECT id, user_id, is_default FROM decks WHERE id IN (${marks(deckIds.length)})`).bind(...(deckIds.length ? deckIds : [""])),
    db.prepare(`SELECT id, user_id FROM cards WHERE id IN (${marks(cardIds.length)})`).bind(...(cardIds.length ? cardIds : [""])),
  ]);
  if (!who.results.length) return c.json({ error: 'unauthorized' }, 401);
  const deckOwner = new Map(decks.results.map((d) => [d.id, d]));
  const cardOwner = new Map(cards.results.map((r) => [r.id, r.user_id]));
  const myDecks = new Set([...deckOwner].filter(([, d]) => d.user_id === userId).map(([k]) => k));
  const myCards = new Set([...cardOwner].filter(([, u]) => u === userId).map(([k]) => k));

  for (const r of rowsOf('decks')) {
    const d = deckOwner.get(r.id as string);
    if (d && d.user_id !== userId) return c.json({ error: 'conflict' }, 409);
    if (d?.is_default && r.deleted_at !== null) return bad(c, 'default_deck_protected');
  }
  for (const r of rowsOf('cards')) {
    if (cardOwner.has(r.id as string) && cardOwner.get(r.id as string) !== userId) return c.json({ error: 'conflict' }, 409);
    if (!myDecks.has(r.deck_id as string) && !batchDecks.has(r.deck_id as string)) return bad(c, 'unknown_deck');
  }
  for (const r of [...rowsOf('review_states'), ...rowsOf('review_logs')]) {
    if (!myCards.has(r.card_id as string) && !batchCards.has(r.card_id as string)) return bad(c, 'unknown_card');
  }

  // One batch is one transaction: bump the user's counter once, then every row it changes carries that seq.
  const seqOf = '(SELECT seq FROM users WHERE id = ?)';
  const statements: D1PreparedStatement[] = [db.prepare('UPDATE users SET seq = seq + 1 WHERE id = ?').bind(userId)];
  for (const { table, row } of items) {
    const cols = Object.keys(row);
    const names = [...cols, 'user_id', ...(table === 'decks' ? ['is_default'] : []), 'seq'];
    const values = [...cols.map((k) => row[k]), userId, ...(table === 'decks' ? [0] : [])];
    const insert = `INSERT ${table === 'review_logs' ? 'OR IGNORE ' : ''}INTO ${table} (${names.join(', ')}) VALUES (${[...values.map(() => '?'), seqOf].join(', ')})`;
    const update = table === 'review_logs' ? '' : ` ON CONFLICT (${PK[table]}) DO UPDATE SET ${cols.filter((k) => k !== PK[table]).concat('seq').map((k) => `${k} = excluded.${k}`).join(', ')} WHERE excluded.updated_at > ${table}.updated_at AND ${table}.user_id = excluded.user_id`;
    statements.push(db.prepare(insert + update).bind(...values, userId));
  }
  statements.push(db.prepare('SELECT seq FROM users WHERE id = ?').bind(userId));

  const results = await db.batch<{ seq: number }>(statements);
  const applied = results.slice(1, -1).reduce((n, r) => n + (r.meta.changes ?? 0), 0);
  return c.json({ seq: results.at(-1)!.results[0].seq, applied, ignored: items.length - applied });
};

export const PULL_SQL: Record<SyncTable, string> = {
  decks: 'SELECT id, name, is_default, updated_at, deleted_at, seq FROM decks WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?',
  cards: 'SELECT id, deck_id, word, lemma, meaning_vi, ipa, example, source_sentence, sentence_vi, source_url, tags, meaning_source, updated_at, deleted_at, seq FROM cards WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?',
  review_states: 'SELECT card_id, state, due_at, last_review_at, stability, difficulty, reps, lapses, updated_at, seq FROM review_states WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?',
  review_logs: 'SELECT id, card_id, rating, mode, reviewed_at, seq FROM review_logs WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?',
};

export const pullHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const since = Number(c.req.query('since') ?? 0);
  const asked = Number(c.req.query('limit') ?? 100);
  if (!Number.isInteger(since) || since < 0 || !Number.isInteger(asked)) return bad(c, 'bad_query');
  // limit >= MAX_BATCH so one push batch (one seq) always fits inside a page
  const limit = Math.min(200, Math.max(MAX_BATCH, asked));
  const userId = c.get('userId');
  const db = c.env.DB;
  const tables = Object.keys(PULL_SQL) as SyncTable[];
  const found = await db.batch<{ seq: number }>(tables.map((t) => db.prepare(PULL_SQL[t]).bind(userId, since, limit + 1)));
  const user = await db.prepare('SELECT new_per_day FROM users WHERE id = ?').bind(userId).first<{ new_per_day: number }>();
  if (!user) return c.json({ error: 'unauthorized' }, 401);

  // A table that returned limit+1 rows may hold more rows of its last seq, so drop that seq and everything after.
  const cutoffs = found.filter((r) => r.results.length > limit).map((r) => r.results[limit].seq);
  const more = cutoffs.length > 0;
  const cutoff = more ? Math.min(...cutoffs) : Infinity;
  const items = tables.flatMap((table, i) => found[i].results.filter((r) => r.seq < cutoff).map((row) => ({ table, row })))
    .sort((a, b) => a.row.seq - b.row.seq);
  return c.json({ seq: items.length ? items[items.length - 1].row.seq : since, items, more, newPerDay: user.new_per_day, userId });
};
