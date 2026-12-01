CREATE TABLE scene_history_state (
  scene_id TEXT PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
  undo_revisions_json TEXT NOT NULL DEFAULT '[]',
  redo_revisions_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
