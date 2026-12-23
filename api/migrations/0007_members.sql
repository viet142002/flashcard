-- FR-28: who an admin invited or blocked. Emails are stored lowercase.
CREATE TABLE members (
  email TEXT PRIMARY KEY,
  ai_limit INTEGER NOT NULL DEFAULT 50,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
