CREATE TABLE IF NOT EXISTS asset_pipeline_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('planned','running','completed','failed','blocked','cancelled')),
  plan_json TEXT NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_asset_pipeline_runs_project_updated
  ON asset_pipeline_runs(project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS asset_pipeline_stages (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES asset_pipeline_runs(id) ON DELETE CASCADE,
  stage_key TEXT NOT NULL,
  stage_index INTEGER NOT NULL CHECK(stage_index >= 0),
  stage_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','running','passed','failed','blocked','skipped','interrupted')),
  input_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT,
  error_json TEXT,
  output_manifest_json TEXT NOT NULL DEFAULT '[]',
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(run_id, stage_key),
  UNIQUE(run_id, stage_index)
);

CREATE INDEX IF NOT EXISTS idx_asset_pipeline_stages_run_order
  ON asset_pipeline_stages(run_id, stage_index);
