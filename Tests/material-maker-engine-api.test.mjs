import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('project-scoped Material Maker API dispatches export and fails tasks with diagnostics when runtime is missing', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-material-maker-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const calls = [];
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    materialMakerEngineAdapter: {
      async exportMaterial(input) {
        calls.push(input);
        return { operation: 'export-material', passed: false, blocked: true, error: 'MATERIAL_MAKER_NOT_INSTALLED' };
      },
    },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const created = await fetch(base + '/api/v1/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Material Maker API Fixture' }),
    });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    const response = await fetch(`${base}/api/v1/projects/${project.id}/material-maker/export-material`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputPath: 'Materials/stone.ptex', outputDirectory: 'Build/Stone', target: 'Godot' }),
    });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.result.error, 'MATERIAL_MAKER_NOT_INSTALLED');
    assert.equal(calls[0].projectDirectory, project.directory);
    assert.equal(calls[0].inputPath, 'Materials/stone.ptex');
    assert.equal(calls[0].outputDirectory, 'Build/Stone');
    assert.equal(calls[0].target, 'Godot');

    const taskCreated = await fetch(base + '/api/v1/tasks', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Export procedural material', taskType: 'material-maker-export', projectId: project.id,
        input: { inputPath: 'Materials/stone.ptex', outputDirectory: 'Build/TaskStone', target: 'Godot' },
      }),
    });
    assert.equal(taskCreated.status, 201);
    const task = (await taskCreated.json()).task;
    const taskResponse = await fetch(`${base}/api/v1/tasks/${task.id}/execute`, { method: 'POST' });
    assert.equal(taskResponse.status, 422);
    const taskResult = await taskResponse.json();
    assert.equal(taskResult.status, 'failed');
    assert.equal(taskResult.error.code, 'MATERIAL_MAKER_NOT_INSTALLED');
    assert.equal(calls[1].outputDirectory, 'Build/TaskStone');

    const diagnostics = await fetch(`${base}/api/v1/diagnostics?projectId=${project.id}`);
    const diagnosticItems = (await diagnostics.json()).items;
    assert.ok(diagnosticItems.some(item => item.code === 'MATERIAL_MAKER_NOT_INSTALLED'));
    const unknown = await fetch(base + '/api/v1/projects/missing/material-maker/export-material', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputPath: 'a.ptex', outputDirectory: 'b' }),
    });
    assert.equal(unknown.status, 404);
  } finally {
    await app.close();
  }
});
