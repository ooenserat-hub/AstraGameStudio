import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('project-scoped Godot API dispatches approved operations and records blocked runtime state', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-godot-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let call;
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    godotEngineAdapter: { async executeProject(input) { call = input; return { operation: input.operation, passed: false, blocked: true, error: 'GODOT_NOT_INSTALLED' }; } },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const created = await fetch(base + '/api/v1/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Godot API Fixture' }) });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    const response = await fetch(`${base}/api/v1/projects/${project.id}/godot`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ operation: 'import' }) });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.result.error, 'GODOT_NOT_INSTALLED');
    assert.equal(call.operation, 'import');
    assert.equal(call.projectDirectory, project.directory);
    const unknown = await fetch(`${base}/api/v1/projects/missing/godot`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ operation: 'run' }) });
    assert.equal(unknown.status, 404);
  } finally {
    await app.close();
  }
});
