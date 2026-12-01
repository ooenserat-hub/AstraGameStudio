import { randomUUID } from 'node:crypto';

const now = () => new Date().toISOString();
const json = value => JSON.stringify(value ?? {});
const canonicalJson = value => JSON.stringify((function canonicalize(input) {
  if (Array.isArray(input)) return input.map(item => item === undefined ? null : canonicalize(item));
  if (input && typeof input === 'object') return Object.fromEntries(Object.keys(input).sort().filter(key => input[key] !== undefined).map(key => [key, canonicalize(input[key])]));
  return input;
})(value ?? {}));

export class AssetRepository {
  constructor(db) { this.db = db; }

  list(projectId) {
    return this.db.prepare('SELECT * FROM assets WHERE project_id=? ORDER BY relative_path')
      .all(projectId).map(row => ({ ...row, metadata: JSON.parse(row.metadata_json) }));
  }

  _recordVersion({ projectId, assetId, metadata }) {
    if (!metadata?.integrity || metadata.integrity.algorithm !== 'sha256') return false;
    const digest = metadata.integrity.digest;
    if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest) || metadata.integrity.verifiedDuringRead !== true) {
      throw Object.assign(new Error('Invalid asset version: requires a verified 64-character lowercase SHA-256 digest'), { code: 'ASSET_VERSION_HASH_INVALID' });
    }
    const sizeBytes = metadata.sizeBytes;
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
      throw Object.assign(new Error('Versioned asset metadata requires a safe non-negative sizeBytes value'), { code: 'ASSET_VERSION_SIZE_INVALID' });
    }
    const latest = this.db.prepare('SELECT content_sha256 FROM asset_versions WHERE asset_id=? ORDER BY version_number DESC LIMIT 1')
      .get(assetId);
    if (latest?.content_sha256 === digest) return false;
    const next = this.db.prepare('SELECT COALESCE(MAX(version_number),0)+1 AS value FROM asset_versions WHERE asset_id=?')
      .get(assetId).value;
    this.db.prepare('INSERT INTO asset_versions(id,project_id,asset_id,version_number,content_sha256,size_bytes,metadata_json,observed_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(randomUUID(), projectId, assetId, next, digest, sizeBytes, json(metadata), now());
    return true;
  }

  create({ projectId, relativePath, assetType, metadata = {} }) {
    if (metadata?.integrity !== undefined) {
      throw Object.assign(new Error('Asset integrity metadata is assigned only by verified project discovery'), { status: 400, code: 'ASSET_INTEGRITY_SERVER_MANAGED' });
    }
    const row = { id: randomUUID(), project_id: projectId, relative_path: relativePath,
      asset_type: assetType, metadata_json: json(metadata), created_at: now() };
    this.db.prepare('INSERT INTO assets(id,project_id,relative_path,asset_type,metadata_json,created_at) VALUES(@id,@project_id,@relative_path,@asset_type,@metadata_json,@created_at)').run(row);
    return { ...row, metadata };
  }

  upsertDiscovered(projectId, records) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = this._upsertDiscovered(projectId, records);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  _upsertDiscovered(projectId, records) {
    const existing = this.db.prepare('SELECT id,metadata_json,asset_type FROM assets WHERE project_id=? AND relative_path=?');
    const upsert = this.db.prepare('INSERT INTO assets(id,project_id,relative_path,asset_type,metadata_json,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(project_id,relative_path) DO UPDATE SET asset_type=excluded.asset_type,metadata_json=excluded.metadata_json');
    const counts = { registered: 0, updated: 0, unchanged: 0, versionsCreated: 0 };
    for (const record of records) {
      const previous = existing.get(projectId, record.relativePath);
      const metadataJson = json(record.metadata);
      const assetId = previous?.id || randomUUID();
      if (!previous) counts.registered++;
      else if (previous.asset_type === record.assetType && previous.metadata_json === metadataJson) counts.unchanged++;
      else counts.updated++;
      upsert.run(assetId, projectId, record.relativePath, record.assetType, metadataJson, now());
      if (this._recordVersion({ projectId, assetId, metadata: record.metadata })) counts.versionsCreated++;
    }
    return { ...counts, total: records.length };
  }

  listVersions(projectId, relativePath) {
    const asset = this.db.prepare('SELECT id FROM assets WHERE project_id=? AND relative_path=?')
      .get(projectId, relativePath);
    if (!asset) return null;
    return this.db.prepare('SELECT id,project_id,asset_id,version_number,content_sha256,size_bytes,metadata_json,observed_at FROM asset_versions WHERE project_id=? AND asset_id=? ORDER BY version_number DESC')
      .all(projectId, asset.id).map(row => ({ ...row, metadata: JSON.parse(row.metadata_json) }));
  }

  recordLineage(input) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = this._recordLineage(input);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  _recordLineage({ projectId, sourcePath, derivedPath, transformation, toolId, toolVersion = null, metadata = {} }) {
    const safeRelativePath = value => typeof value === 'string' && value.length > 0 && value.length <= 1024 && !value.includes(String.fromCharCode(0)) && !value.includes(':') && !/^(?:[a-zA-Z]:|[\\/])/.test(value) && !value.split(/[\\/]/).some(part => !part || part === '.' || part === '..');
    if (!safeRelativePath(sourcePath) || !safeRelativePath(derivedPath) || sourcePath === derivedPath) {
      throw Object.assign(new Error('Source and derived asset paths must be distinct project-relative paths'), { status: 400, code: 'ASSET_LINEAGE_PATH_INVALID' });
    }
    if (typeof transformation !== 'string' || !transformation.trim() || transformation.length > 120 ||
        typeof toolId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(toolId) ||
        (toolVersion !== null && (typeof toolVersion !== 'string' || !toolVersion.trim() || toolVersion.length > 100)) ||
        !metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      throw Object.assign(new Error('Invalid asset lineage transformation, tool identity, version, or metadata'), { status: 400, code: 'ASSET_LINEAGE_INPUT_INVALID' });
    }
    const latest = this.db.prepare('SELECT a.id AS asset_id,a.relative_path,v.id AS version_id,v.version_number,v.content_sha256,v.size_bytes FROM assets a JOIN asset_versions v ON v.asset_id=a.id AND v.project_id=a.project_id WHERE a.project_id=? AND a.relative_path=? ORDER BY v.version_number DESC LIMIT 1');
    const source = latest.get(projectId, sourcePath);
    const derived = latest.get(projectId, derivedPath);
    if (!source || !derived) {
      throw Object.assign(new Error('Both source and derived assets must have a recorded content-hash version'), { status: 409, code: 'ASSET_LINEAGE_VERSION_REQUIRED' });
    }
    if (source.asset_id === derived.asset_id || source.version_id === derived.version_id) {
      throw Object.assign(new Error('An asset version cannot be its own derived output'), { status: 400, code: 'ASSET_LINEAGE_CYCLE' });
    }
    const cycle = this.db.prepare('WITH RECURSIVE reachable(version_id) AS (SELECT derived_version_id FROM asset_lineage WHERE source_version_id=? UNION SELECT l.derived_version_id FROM asset_lineage l JOIN reachable r ON l.source_version_id=r.version_id) SELECT 1 AS found FROM reachable WHERE version_id=? LIMIT 1')
      .get(derived.version_id, source.version_id);
    if (cycle) throw Object.assign(new Error('Asset lineage would create a directed cycle'), { status: 409, code: 'ASSET_LINEAGE_CYCLE' });
    const normalizedToolVersion = toolVersion?.trim() || '';
    const metadataJson = canonicalJson(metadata);
    const existing = this.db.prepare('SELECT id,metadata_json FROM asset_lineage WHERE source_version_id=? AND derived_version_id=? AND transformation=? AND tool_id=? AND tool_version=?')
      .get(source.version_id, derived.version_id, transformation.trim(), toolId, normalizedToolVersion);
    if (existing) {
      if (existing.metadata_json !== metadataJson) throw Object.assign(new Error('Existing lineage edge has conflicting metadata'), { status: 409, code: 'ASSET_LINEAGE_METADATA_CONFLICT' });
      return { created: false, ...this.getLineageById(projectId, existing.id) };
    }
    const id = randomUUID();
    this.db.prepare('INSERT INTO asset_lineage(id,project_id,source_version_id,derived_version_id,transformation,tool_id,tool_version,metadata_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id, projectId, source.version_id, derived.version_id, transformation.trim(), toolId, normalizedToolVersion, metadataJson, now());
    return { created: true, ...this.getLineageById(projectId, id) };
  }

  recordTransformationAtomic({ projectId, records, lineageEdges }) {
    if (!Array.isArray(records) || !Array.isArray(lineageEdges) || lineageEdges.length < 1) {
      throw Object.assign(new Error('Atomic transformation requires asset records and lineage edges'), { status: 400, code: 'ASSET_TRANSFORMATION_INPUT_INVALID' });
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const assetSync = this._upsertDiscovered(projectId, records);
      const lineage = lineageEdges.map(edge => this._recordLineage({ projectId, ...edge }));
      this.db.exec('COMMIT');
      return { assetSync, lineage };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  getLineageById(projectId, id) {
    const row = this.db.prepare('SELECT l.id,l.project_id,l.transformation,l.tool_id,l.tool_version,l.metadata_json,l.created_at,sv.version_number AS source_version_number,sv.content_sha256 AS source_sha256,sa.relative_path AS source_path,dv.version_number AS derived_version_number,dv.content_sha256 AS derived_sha256,da.relative_path AS derived_path FROM asset_lineage l JOIN asset_versions sv ON sv.id=l.source_version_id AND sv.project_id=l.project_id JOIN assets sa ON sa.id=sv.asset_id AND sa.project_id=l.project_id JOIN asset_versions dv ON dv.id=l.derived_version_id AND dv.project_id=l.project_id JOIN assets da ON da.id=dv.asset_id AND da.project_id=l.project_id WHERE l.project_id=? AND l.id=?')
      .get(projectId, id);
    return row ? { ...row, metadata: JSON.parse(row.metadata_json) } : null;
  }

  listLineage(projectId) {
    const ids = this.db.prepare('SELECT id FROM asset_lineage WHERE project_id=? ORDER BY created_at DESC,id DESC')
      .all(projectId);
    return ids.map(row => this.getLineageById(projectId, row.id));
  }
}

export class AssetPipelineJournalRepository {
  constructor(db) { this.db = db; }

  createOrGetRun({ runId, projectId, stages }) {
    if (typeof runId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(runId)) {
      throw Object.assign(new Error('Pipeline run ID is invalid'), { status: 400, code: 'PIPELINE_RUN_ID_INVALID' });
    }
    const planJson = canonicalJson(stages);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db.prepare('SELECT * FROM asset_pipeline_runs WHERE id=?').get(runId);
      if (existing) {
        if (existing.project_id !== projectId || existing.plan_json !== planJson) {
          throw Object.assign(new Error('Run ID already belongs to a different project or plan'), { status: 409, code: 'PIPELINE_RUN_CONFLICT' });
        }
      } else {
        const stamp = now();
        this.db.prepare('INSERT INTO asset_pipeline_runs(id,project_id,status,plan_json,summary_json,created_at,started_at,completed_at,updated_at) VALUES(?,?,\'planned\',?,\'{}\',?,NULL,NULL,?)')
          .run(runId, projectId, planJson, stamp, stamp);
        const insert = this.db.prepare('INSERT INTO asset_pipeline_stages(id,run_id,stage_key,stage_index,stage_type,status,input_json,result_json,error_json,output_manifest_json,attempt_count,started_at,completed_at,updated_at) VALUES(?,?,?,?,?,\'pending\',?,NULL,NULL,\'[]\',0,NULL,NULL,?)');
        stages.forEach((stage, index) => insert.run(randomUUID(), runId, stage.id, index, stage.type, canonicalJson(stage), stamp));
      }
      this.db.exec('COMMIT');
      return this.getRun(runId);
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  claimRun(runId) {
    const stamp = now();
    const claimed = this.db.prepare("UPDATE asset_pipeline_runs SET status='running',started_at=COALESCE(started_at,?),completed_at=NULL,updated_at=? WHERE id=? AND status IN ('planned','failed','blocked')")
      .run(stamp, stamp, runId);
    if (claimed.changes !== 1) {
      throw Object.assign(new Error('Pipeline run is already active or cannot be resumed from its current state'), {
        status: 409, code: 'PIPELINE_RUN_ACTIVE',
      });
    }
    return this.getRun(runId);
  }

  getRun(runId) {
    const row = this.db.prepare('SELECT * FROM asset_pipeline_runs WHERE id=?').get(runId);
    if (!row) return null;
    const stages = this.db.prepare('SELECT * FROM asset_pipeline_stages WHERE run_id=? ORDER BY stage_index').all(runId).map(stage => ({
      ...stage,
      input: JSON.parse(stage.input_json),
      result: stage.result_json ? JSON.parse(stage.result_json) : null,
      error: stage.error_json ? JSON.parse(stage.error_json) : null,
      outputManifest: JSON.parse(stage.output_manifest_json),
    }));
    return { ...row, plan: JSON.parse(row.plan_json), summary: JSON.parse(row.summary_json), stages };
  }

  markStageRunning(runId, stageKey) {
    const stamp = now();
    const result = this.db.prepare("UPDATE asset_pipeline_stages SET status='running',attempt_count=attempt_count+1,started_at=?,completed_at=NULL,error_json=NULL,updated_at=? WHERE run_id=? AND stage_key=? AND status IN ('pending','failed','blocked','skipped')")
      .run(stamp, stamp, runId, stageKey);
    if (result.changes !== 1) throw Object.assign(new Error('Pipeline stage is not eligible to start'), { status: 409, code: 'PIPELINE_STAGE_STATE_CONFLICT' });
    this.db.prepare("UPDATE asset_pipeline_runs SET status='running',started_at=COALESCE(started_at,?),completed_at=NULL,updated_at=? WHERE id=?")
      .run(stamp, stamp, runId);
  }

  markStagePassed(runId, stageKey, { result, outputManifest = [] } = {}) {
    const stamp = now();
    const updated = this.db.prepare("UPDATE asset_pipeline_stages SET status='passed',result_json=?,error_json=NULL,output_manifest_json=?,completed_at=?,updated_at=? WHERE run_id=? AND stage_key=? AND status='running'")
      .run(json(result), json(outputManifest), stamp, stamp, runId, stageKey);
    if (updated.changes !== 1) throw Object.assign(new Error('Pipeline stage completion lost its running claim'), { status: 409, code: 'PIPELINE_STAGE_STATE_CONFLICT' });
  }

  markStageFailed(runId, stageKey, status, error, { result = null, outputManifest = [] } = {}) {
    if (!['failed','blocked','skipped','interrupted'].includes(status)) throw new TypeError('Invalid terminal stage status');
    const stamp = now();
    this.db.prepare('UPDATE asset_pipeline_stages SET status=?,result_json=?,error_json=?,output_manifest_json=?,completed_at=?,updated_at=? WHERE run_id=? AND stage_key=?')
      .run(status, result === null ? null : json(result), json(error), json(outputManifest), stamp, stamp, runId, stageKey);
  }

  markRunFinished(runId, status, summary = {}) {
    if (!['completed','failed','blocked','cancelled'].includes(status)) throw new TypeError('Invalid pipeline run status');
    const stamp = now();
    this.db.prepare('UPDATE asset_pipeline_runs SET status=?,summary_json=?,completed_at=?,updated_at=? WHERE id=?')
      .run(status, json(summary), stamp, stamp, runId);
    return this.getRun(runId);
  }

  markAbandonedRunsInterrupted(projectId = null) {
    const rows = projectId === null
      ? this.db.prepare("SELECT id FROM asset_pipeline_runs WHERE status='running'").all()
      : this.db.prepare("SELECT id FROM asset_pipeline_runs WHERE project_id=? AND status='running'").all(projectId);
    const stamp = now();
    for (const row of rows) {
      this.db.prepare("UPDATE asset_pipeline_stages SET status='interrupted',error_json=?,completed_at=?,updated_at=? WHERE run_id=? AND status='running'")
        .run(json({ code: 'PIPELINE_PROCESS_INTERRUPTED', message: 'Process ended before the stage completion was durably recorded; inspect outputs before retrying' }), stamp, stamp, row.id);
      this.db.prepare("UPDATE asset_pipeline_runs SET status='blocked',summary_json=?,completed_at=?,updated_at=? WHERE id=?")
        .run(json({ recoveryRequired: true, reason: 'PIPELINE_PROCESS_INTERRUPTED' }), stamp, stamp, row.id);
    }
    return rows.length;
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
