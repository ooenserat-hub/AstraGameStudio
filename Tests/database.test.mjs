import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseConnection } from '../Platform/Database/connection.mjs';
import { ProjectRepository } from '../Platform/Database/repositories/project-repository.mjs';
import { DiagnosticsRepository } from '../Platform/Database/repositories/diagnostics-repository.mjs';

test('applies the initial SQLite migration and creates the expected tables', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-db-'));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    const migrations = await database.migrate();
    assert.equal(migrations.length, 10);
    const tables = database.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x => x.name);
    for (const name of ['projects','engine_installations','assets','plugins','tasks','agent_runs','diagnostics','api_audit','settings','content_search','scenes','scene_transactions','scene_history_state','asset_versions','asset_lineage','asset_pipeline_runs','asset_pipeline_stages']) {
      assert.ok(tables.includes(name), 'missing table ' + name);
    }
  } finally { database.close(); await rm(root, { recursive: true, force: true }); }
});

test('migrations 007 through 010 upgrade an existing v6 database without changing saved scenes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-db-upgrade-'));
  const database = new DatabaseConnection(path.join(root, 'legacy.sqlite'));
  try {
    database.db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for (const name of ['001_initial.sql','002_domain_constraints.sql','003_content_search.sql','004_scenes.sql','005_scene_revisions.sql','006_scene_journal_integrity.sql']) {
      const sql = await readFile(new URL('../Platform/Database/migrations/' + name, import.meta.url), 'utf8');
      database.db.exec('BEGIN IMMEDIATE');
      database.db.exec(sql);
      database.db.prepare('INSERT INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)').run(Number(name.slice(0,3)), name, new Date().toISOString());
      database.db.exec('COMMIT');
    }
    const project = new ProjectRepository(database.db).create({ name: 'Legacy Scene Project', directory: path.join(root, 'project') });
    const document = { version: 2, width: 900, height: 560, background: '#182235', groups: [], objects: [] };
    database.db.prepare('INSERT INTO scenes(id,project_id,name,scene_json,created_at,updated_at) VALUES(?,?,?,?,?,?)')
      .run('legacy-scene', project.id, 'Legacy Scene', JSON.stringify(document), new Date().toISOString(), new Date().toISOString());
    const applied = await database.migrate();
    assert.equal(applied.length, 10);
    assert.deepEqual(applied.map(item => item.version), [1,2,3,4,5,6,7,8,9,10]);
    const upgraded = database.db.prepare('SELECT revision,scene_json FROM scenes WHERE id=?').get('legacy-scene');
    assert.equal(upgraded.revision, 0);
    assert.deepEqual(JSON.parse(upgraded.scene_json), document);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM scene_transactions').get().count, 0);
  } finally { database.close(); await rm(root, { recursive: true, force: true }); }
});

test('project repository persists, retrieves and updates project status', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-db-'));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const repository = new ProjectRepository(database.db);
    const project = repository.create({ name: 'DB Test', directory: path.join(root, 'DB Test') });
    assert.equal(repository.getById(project.id).name, 'DB Test');
    assert.equal(repository.updateStatus(project.id, 'ready').status, 'ready');
    assert.equal(repository.updateStatus('missing', 'ready'), null);
  } finally { database.close(); await rm(root, { recursive: true, force: true }); }
});

test('diagnostics repository persists structured diagnostic details', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-db-'));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const repository = new DiagnosticsRepository(database.db);
    repository.add({ component: 'test', severity: 'warning', code: 'TEST_WARNING', message: 'Example', details: { count: 2 } });
    const rows = repository.list();
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].details, { count: 2 });
  } finally { database.close(); await rm(root, { recursive: true, force: true }); }
});
