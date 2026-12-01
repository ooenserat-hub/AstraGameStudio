CREATE UNIQUE INDEX IF NOT EXISTS idx_assets_id_project ON assets(id, project_id);

CREATE TABLE IF NOT EXISTS asset_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL,
  version_number INTEGER NOT NULL CHECK(version_number > 0),
  content_sha256 TEXT NOT NULL CHECK(
    length(content_sha256) = 64 AND content_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  observed_at TEXT NOT NULL,
  UNIQUE(asset_id, version_number),
  UNIQUE(id, project_id),
  FOREIGN KEY(asset_id, project_id) REFERENCES assets(id, project_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_asset_versions_project_asset
  ON asset_versions(project_id, asset_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_asset_versions_content_hash
  ON asset_versions(asset_id, content_sha256);

CREATE TABLE IF NOT EXISTS asset_lineage (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_version_id TEXT NOT NULL,
  derived_version_id TEXT NOT NULL,
  transformation TEXT NOT NULL CHECK(length(trim(transformation)) BETWEEN 1 AND 120),
  tool_id TEXT NOT NULL CHECK(length(trim(tool_id)) BETWEEN 1 AND 80),
  tool_version TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  CHECK(source_version_id <> derived_version_id),
  FOREIGN KEY(source_version_id, project_id)
    REFERENCES asset_versions(id, project_id) ON DELETE CASCADE,
  FOREIGN KEY(derived_version_id, project_id)
    REFERENCES asset_versions(id, project_id) ON DELETE CASCADE,
  UNIQUE(source_version_id, derived_version_id, transformation, tool_id, tool_version)
);

CREATE INDEX IF NOT EXISTS idx_asset_lineage_project_created
  ON asset_lineage(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_asset_lineage_derived
  ON asset_lineage(derived_version_id);
