import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('project-scoped Blender API dispatches GLB export and returns blocked runtime state', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-blender-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let call;
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    blenderEngineAdapter: { async exportGlb(input) { call = input; return { operation: 'export-glb', passed: false, blocked: true, error: 'BLENDER_NOT_INSTALLED' }; } },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const created = await fetch(base + '/api/v1/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Blender API Fixture' }) });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    const response = await fetch(`${base}/api/v1/projects/${project.id}/blender/export-glb`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inputPath: 'Assets/source.blend', outputPath: 'Build/model.glb' }) });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.result.error, 'BLENDER_NOT_INSTALLED');
    assert.equal(call.projectDirectory, project.directory);
    assert.equal(call.inputPath, 'Assets/source.blend');
    assert.equal(call.outputPath, 'Build/model.glb');
    const taskCreated = await fetch(base + '/api/v1/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Export Blender model', taskType: 'blender-export-glb', projectId: project.id, input: { inputPath: 'Assets/source.blend', outputPath: 'Build/task-model.glb' } }) });
    assert.equal(taskCreated.status, 201);
    const task = (await taskCreated.json()).task;
    const taskResponse = await fetch(`${base}/api/v1/tasks/${task.id}/execute`, { method: 'POST' });
    assert.equal(taskResponse.status, 422);
    const taskResult = await taskResponse.json();
    assert.equal(taskResult.status, 'failed');
    assert.equal(taskResult.error.code, 'BLENDER_NOT_INSTALLED');
    assert.equal(call.outputPath, 'Build/task-model.glb');
    const diagnostics = await fetch(`${base}/api/v1/diagnostics?projectId=${project.id}`);
    const diagnosticItems = (await diagnostics.json()).items;
    assert.ok(diagnosticItems.some(item => item.code === 'BLENDER_NOT_INSTALLED'));
    const unknown = await fetch(`${base}/api/v1/projects/missing/blender/export-glb`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inputPath: 'a.blend', outputPath: 'b.glb' }) });
    assert.equal(unknown.status, 404);
  } finally {
    await app.close();
  }
});
