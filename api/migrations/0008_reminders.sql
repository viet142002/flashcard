-- FR-14 on the web: one row per device that asked to be reminded.
CREATE TABLE reminders (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  minute INTEGER NOT NULL,
  tz INTEGER NOT NULL,
  last_day TEXT
);
CREATE INDEX reminders_user ON reminders (user_id);
