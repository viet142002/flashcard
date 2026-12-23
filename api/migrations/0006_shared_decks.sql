-- A snapshot of one deck that any invited user holding the link may copy (FR-27).
CREATE TABLE shared_decks (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, deck_id TEXT NOT NULL, name TEXT NOT NULL, count INTEGER NOT NULL, cards_json TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX shared_decks_user_deck ON shared_decks (user_id, deck_id);
