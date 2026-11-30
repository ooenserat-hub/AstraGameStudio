import { randomUUID } from 'node:crypto';

const now = () => new Date().toISOString();
const json = value => JSON.stringify(value ?? {});

export class AssetRepository {
  constructor(db) { this.db = db; }
  list(projectId) { return this.db.prepare('SELECT * FROM assets WHERE project_id=? ORDER BY relative_path').all(projectId).map(x => ({ ...x, metadata: JSON.parse(x.metadata_json) })); }
  create({ projectId, relativePath, assetType, metadata = {} }) {
    const row = { id: randomUUID(), project_id: projectId, relative_path: relativePath, asset_type: assetType, metadata_json: json(metadata), created_at: now() };
    this.db.prepare('INSERT INTO assets(id,project_id,relative_path,asset_type,metadata_json,created_at) VALUES(@id,@project_id,@relative_path,@asset_type,@metadata_json,@created_at)').run(row);
    return { ...row, metadata };
  }
  upsertDiscovered(projectId, records) {
    const existing = this.db.prepare('SELECT metadata_json,asset_type FROM assets WHERE project_id=? AND relative_path=?');
    const upsert = this.db.prepare(`INSERT INTO assets(id,project_id,relative_path,asset_type,metadata_json,created_at)
      VALUES(?,?,?,?,?,?) ON CONFLICT(project_id,relative_path) DO UPDATE SET
      asset_type=excluded.asset_type,metadata_json=excluded.metadata_json`);
    const counts = { registered: 0, updated: 0, unchanged: 0 };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const record of records) {
        const previous = existing.get(projectId, record.relativePath);
        const metadataJson = json(record.metadata);
        if (!previous) counts.registered++;
        else if (previous.asset_type === record.assetType && previous.metadata_json === metadataJson) counts.unchanged++;
        else counts.updated++;
        upsert.run(randomUUID(), projectId, record.relativePath, record.assetType, metadataJson, now());
      }
      this.db.exec('COMMIT');
      return { ...counts, total: records.length };
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}

export class PluginRepository {
  constructor(db) { this.db = db; }
  list(projectId = null) {
    const rows = projectId === null
      ? this.db.prepare('SELECT * FROM plugins ORDER BY plugin_key').all()
      : this.db.prepare('SELECT * FROM plugins WHERE project_id=? ORDER BY plugin_key').all(projectId);
    return rows.map(x => ({ ...x, enabled: Boolean(x.enabled), config: JSON.parse(x.config_json) }));
  }
  setEnabled({ projectId = null, pluginKey, version = null, enabled, config = {} }) {
    const existing = this.db.prepare('SELECT id FROM plugins WHERE project_id IS ? AND plugin_key=?').get(projectId, pluginKey);
    const row = { id: existing?.id ?? randomUUID(), project_id: projectId, plugin_key: pluginKey, version,
      enabled: enabled ? 1 : 0, config_json: json(config) };
    if (existing) this.db.prepare('UPDATE plugins SET version=@version,enabled=@enabled,config_json=@config_json WHERE id=@id').run(row);
    else this.db.prepare('INSERT INTO plugins(id,project_id,plugin_key,version,enabled,config_json) VALUES(@id,@project_id,@plugin_key,@version,@enabled,@config_json)').run(row);
    return { ...row, enabled: Boolean(row.enabled), config };
  }
}

export class TaskRepository {
  constructor(db) { this.db = db; }
  getById(id) { return this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id) ?? null; }
  list(projectId = null) {
    const rows = projectId === null ? this.db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all()
      : this.db.prepare('SELECT * FROM tasks WHERE project_id=? ORDER BY created_at DESC').all(projectId);
    return rows.map(x => ({ ...x, input: JSON.parse(x.input_json), result: x.result_json ? JSON.parse(x.result_json) : null }));
  }
  create({ projectId = null, title, taskType, input = {} }) {
    const stamp = now();
    const row = { id: randomUUID(), project_id: projectId, title, task_type: taskType, status: 'pending',
      input_json: json(input), result_json: null, created_at: stamp, updated_at: stamp };
    this.db.prepare('INSERT INTO tasks(id,project_id,title,task_type,status,input_json,result_json,created_at,updated_at) VALUES(@id,@project_id,@title,@task_type,@status,@input_json,@result_json,@created_at,@updated_at)').run(row);
    return { ...row, input, result: null };
  }
  claimForExecution({ taskId, agentRuns, agentType, input = {} }) {
    const startedAt = now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const claimed = this.db.prepare("UPDATE tasks SET status='running',result_json=NULL,updated_at=? WHERE id=? AND status='pending'")
        .run(startedAt, taskId);
      if (claimed.changes !== 1) {
        this.db.exec('ROLLBACK');
        return null;
      }
      const run = agentRuns.create({ taskId, agentType, input });
      agentRuns.updateStatus(run.id, 'running', null, startedAt, null);
      this.db.exec('COMMIT');
      return { run, startedAt };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  updateStatus(id, status, result = null) {
    const transitions = {
      pending: new Set(['running', 'cancelled']),
      running: new Set(['completed', 'failed', 'cancelled'])
    };
    const current = this.getById(id);
    if (!current || !transitions[current.status]?.has(status)) return null;
    const updated = this.db.prepare('UPDATE tasks SET status=?,result_json=?,updated_at=? WHERE id=? AND status=?')
      .run(status, result === null ? null : json(result), now(), id, current.status);
    return updated.changes === 1 ? this.getById(id) : null;
  }
}

export class AgentRunRepository {
  constructor(db) { this.db = db; }
  create({ taskId = null, agentType, input = {} }) {
    const row = { id: randomUUID(), task_id: taskId, agent_type: agentType, status: 'planned', input_json: json(input), output_json: null, started_at: null, finished_at: null };
    this.db.prepare('INSERT INTO agent_runs(id,task_id,agent_type,status,input_json,output_json,started_at,finished_at) VALUES(@id,@task_id,@agent_type,@status,@input_json,@output_json,@started_at,@finished_at)').run(row);
    return row;
  }
  getById(id) { return this.db.prepare('SELECT * FROM agent_runs WHERE id=?').get(id) ?? null; }
  updateStatus(id, status, output = null, startedAt = null, finishedAt = null) {
    const transitions = { planned: new Set(['running', 'cancelled']), running: new Set(['completed', 'failed', 'cancelled']) };
    const current = this.getById(id);
    if (!current || !transitions[current.status]?.has(status)) return null;
    const result = this.db.prepare('UPDATE agent_runs SET status=?,output_json=?,started_at=COALESCE(?,started_at),finished_at=? WHERE id=? AND status=?')
      .run(status, output === null ? null : json(output), startedAt, finishedAt, id, current.status);
    return result.changes === 1 ? this.getById(id) : null;
  }
  list(taskId) { return this.db.prepare('SELECT * FROM agent_runs WHERE task_id=? ORDER BY rowid DESC').all(taskId); }
}

export class EngineInstallationRepository {
  constructor(db) { this.db = db; }
  list() { return this.db.prepare('SELECT * FROM engine_installations ORDER BY engine_id,version').all().map(x => ({ ...x, validation: x.validation_json ? JSON.parse(x.validation_json) : null })); }
  upsert({ engineId = 'unreal-engine', version, installPath, source = 'discovery', validationStatus = 'unknown', validation = null }) {
    const row = { id: randomUUID(), engine_id: engineId, version, install_path: installPath, source,
      detected_at: now(), validation_status: validationStatus, validation_json: validation === null ? null : json(validation) };
    this.db.prepare(`INSERT INTO engine_installations(id,engine_id,version,install_path,source,detected_at,validation_status,validation_json)
      VALUES(@id,@engine_id,@version,@install_path,@source,@detected_at,@validation_status,@validation_json)
      ON CONFLICT(install_path) DO UPDATE SET version=excluded.version,source=excluded.source,detected_at=excluded.detected_at,
      validation_status=excluded.validation_status,validation_json=excluded.validation_json`).run(row);
    return this.db.prepare('SELECT * FROM engine_installations WHERE install_path=?').get(installPath);
  }
}

export class SettingsRepository {
  constructor(db) { this.db = db; }
  get(key) {
    const row = this.db.prepare('SELECT value_json,updated_at FROM settings WHERE key=?').get(key);
    return row ? { key, value: JSON.parse(row.value_json), updatedAt: row.updated_at } : null;
  }
  set(key, value) {
    this.db.prepare('INSERT INTO settings(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at')
      .run(key, json(value), now());
    return this.get(key);
  }
}
