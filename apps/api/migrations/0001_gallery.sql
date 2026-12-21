CREATE TABLE IF NOT EXISTS gallery (
  id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE,
  caption TEXT NOT NULL DEFAULT '',
  alt_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS gallery_created_at_idx ON gallery (created_at DESC, id DESC);
