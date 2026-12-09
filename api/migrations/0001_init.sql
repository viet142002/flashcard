CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX decks_user_seq ON decks (user_id, seq);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  word TEXT NOT NULL,
  lemma TEXT NOT NULL,
  meaning_vi TEXT NOT NULL,
  ipa TEXT NOT NULL DEFAULT '',
  example TEXT NOT NULL DEFAULT '',
  source_sentence TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  meaning_source TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX cards_user_seq ON cards (user_id, seq);
CREATE INDEX cards_user_lemma ON cards (user_id, lemma);

CREATE TABLE review_states (
  card_id TEXT PRIMARY KEY,
  state INTEGER NOT NULL DEFAULT 0,
  due_at INTEGER NOT NULL,
  last_review_at INTEGER,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX review_states_seq ON review_states (seq);

CREATE TABLE review_logs (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  rating INTEGER NOT NULL,
  mode TEXT NOT NULL,
  reviewed_at INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX review_logs_seq ON review_logs (seq);

-- WITHOUT ROWID: one b-tree, so one D1 row written per entry instead of two.
CREATE TABLE dictionary (
  word TEXT NOT NULL,
  pos TEXT NOT NULL,
  ipa TEXT NOT NULL DEFAULT '',
  meanings_json TEXT NOT NULL,
  examples_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (word, pos)
) WITHOUT ROWID;

CREATE TABLE ai_cache (
  key TEXT PRIMARY KEY,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE ai_usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
