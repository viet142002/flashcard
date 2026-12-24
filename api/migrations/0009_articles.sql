-- FR-35: articles fetched from feeds. Shared by everyone, no user data.
CREATE TABLE articles (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  summary TEXT NOT NULL,
  content_html TEXT NOT NULL,
  words INTEGER NOT NULL,
  published_at INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE INDEX articles_topic ON articles (topic, published_at);
CREATE INDEX articles_published ON articles (published_at);
