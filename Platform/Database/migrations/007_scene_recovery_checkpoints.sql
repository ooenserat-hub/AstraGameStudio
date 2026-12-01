ALTER TABLE scene_transactions ADD COLUMN snapshot_json TEXT NOT NULL DEFAULT '';
ALTER TABLE scene_transactions ADD COLUMN integrity_version INTEGER NOT NULL DEFAULT 1;
