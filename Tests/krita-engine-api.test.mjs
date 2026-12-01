import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('project-scoped Krita API dispatches raster export and reports missing runtime', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-krita-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let call;
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    kritaEngineAdapter: { async exportImage(input) { call = input; return { operation: 'export-image', passed: false, blocked: true, error: 'KRITA_NOT_INSTALLED' }; } },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const created = await fetch(base + '/api/v1/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Krita API Fixture' }) });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    const response = await fetch(`${base}/api/v1/projects/${project.id}/krita/export-image`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inputPath: 'Art/sprite.kra', outputPath: 'Textures/sprite.png' }) });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.result.error, 'KRITA_NOT_INSTALLED');
    assert.equal(call.projectDirectory, project.directory);
    assert.equal(call.inputPath, 'Art/sprite.kra');
    assert.equal(call.outputPath, 'Textures/sprite.png');
    const taskCreated = await fetch(base + '/api/v1/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Export Krita texture', taskType: 'krita-export-image', projectId: project.id, input: { inputPath: 'Art/sprite.kra', outputPath: 'Textures/task-sprite.png' } }) });
    assert.equal(taskCreated.status, 201);
    const task = (await taskCreated.json()).task;
    const taskResponse = await fetch(`${base}/api/v1/tasks/${task.id}/execute`, { method: 'POST' });
    assert.equal(taskResponse.status, 422);
    const taskResult = await taskResponse.json();
    assert.equal(taskResult.status, 'failed');
    assert.equal(taskResult.error.code, 'KRITA_NOT_INSTALLED');
    assert.equal(call.outputPath, 'Textures/task-sprite.png');
    const diagnostics = await fetch(`${base}/api/v1/diagnostics?projectId=${project.id}`);
    const diagnosticItems = (await diagnostics.json()).items;
    assert.ok(diagnosticItems.some(item => item.code === 'KRITA_NOT_INSTALLED'));
    const unknown = await fetch(`${base}/api/v1/projects/missing/krita/export-image`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inputPath: 'a.kra', outputPath: 'b.png' }) });
    assert.equal(unknown.status, 404);
  } finally {
    await app.close();
  }
});
