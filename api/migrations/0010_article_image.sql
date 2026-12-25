-- FR-35: one cover picture per article, linked from the source.
ALTER TABLE articles ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
