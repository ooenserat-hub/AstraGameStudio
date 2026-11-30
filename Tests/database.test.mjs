import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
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
    assert.equal(migrations.length, 4);
    const tables = database.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x => x.name);
    for (const name of ['projects','engine_installations','assets','plugins','tasks','agent_runs','diagnostics','api_audit','settings','content_search','scenes']) {
      assert.ok(tables.includes(name), 'missing table ' + name);
    }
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
