ALTER TABLE scene_transactions ADD COLUMN payload_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE scene_transactions ADD COLUMN previous_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE scene_transactions ADD COLUMN entry_hash TEXT NOT NULL DEFAULT '';
