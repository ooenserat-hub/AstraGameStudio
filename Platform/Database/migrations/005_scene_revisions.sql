ALTER TABLE scenes ADD COLUMN revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0);

CREATE TABLE IF NOT EXISTS scene_transactions (
  id TEXT PRIMARY KEY,
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK(revision >= 1),
  transaction_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(scene_id, revision),
  UNIQUE(scene_id, transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_scene_transactions_scene_revision
  ON scene_transactions(scene_id, revision DESC);
