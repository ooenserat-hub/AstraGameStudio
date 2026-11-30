-- SQLite UNIQUE treats NULL values as distinct. Normalize global plugin scope.
CREATE UNIQUE INDEX IF NOT EXISTS uq_plugins_scope_key
ON plugins(COALESCE(project_id, '__GLOBAL__'), plugin_key);

CREATE INDEX IF NOT EXISTS idx_agent_runs_status ON agent_runs(status, started_at);
CREATE INDEX IF NOT EXISTS idx_engine_installations_version ON engine_installations(engine_id, version);
CREATE INDEX IF NOT EXISTS idx_api_audit_created ON api_audit(created_at);
