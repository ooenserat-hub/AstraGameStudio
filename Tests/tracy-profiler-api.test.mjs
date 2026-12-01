import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('project-scoped Tracy API inspects native projects, generates overlays and records diagnostics', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-tracy-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const calls = [];
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    tracyProfilerAdapter: {
      async inspectProject(input) {
        calls.push({ operation: 'inspect', ...input });
        return { operation: 'inspect-project', passed: false, status: 'needs-integration', missingRequirements: ['NATIVE_CPP_SOURCES'] };
      },
      async generateIntegration(input) {
        calls.push({ operation: 'generate', ...input });
        return { operation: 'generate-integration', passed: true, status: 'generated-not-applied',
          outputDirectory: 'AstraGenerated/Tracy', files: ['AstraTracy.hpp', 'tracy-integration.cmake'], modifiesProjectSources: false };
      },
    },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const created = await fetch(base + '/api/v1/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Tracy API Fixture' }),
    });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;

    const inspect = await fetch(`${base}/api/v1/projects/${project.id}/tracy/inspect`);
    assert.equal(inspect.status, 200);
    const inspection = await inspect.json();
    assert.equal(inspection.result.status, 'needs-integration');
    assert.equal(calls[0].projectDirectory, project.directory);

    const generate = await fetch(`${base}/api/v1/projects/${project.id}/tracy/generate-integration`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targetName: 'astra_game' }),
    });
    assert.equal(generate.status, 201);
    const generated = await generate.json();
    assert.equal(generated.result.status, 'generated-not-applied');
    assert.equal(generated.result.modifiesProjectSources, false);
    assert.equal(calls[1].targetName, 'astra_game');

    const taskCreated = await fetch(base + '/api/v1/tasks', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Inspect native profiling', taskType: 'tracy-inspect-project', projectId: project.id }),
    });
    assert.equal(taskCreated.status, 201);
    const task = (await taskCreated.json()).task;
    const taskResponse = await fetch(`${base}/api/v1/tasks/${task.id}/execute`, { method: 'POST' });
    assert.equal(taskResponse.status, 200);
    assert.equal((await taskResponse.json()).status, 'completed');

    const generateTaskCreated = await fetch(base + '/api/v1/tasks', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Generate Tracy overlay', taskType: 'tracy-generate-integration', projectId: project.id,
        input: { targetName: 'astra_game' } }),
    });
    assert.equal(generateTaskCreated.status, 201);
    const generateTask = (await generateTaskCreated.json()).task;
    const generateTaskResponse = await fetch(`${base}/api/v1/tasks/${generateTask.id}/execute`, { method: 'POST' });
    assert.equal(generateTaskResponse.status, 200);
    assert.equal((await generateTaskResponse.json()).status, 'completed');

    const diagnostics = await fetch(`${base}/api/v1/diagnostics?projectId=${project.id}`);
    const items = (await diagnostics.json()).items;
    assert.ok(items.some(item => item.code === 'TRACY_INTEGRATION_REQUIRED'));
    assert.ok(items.some(item => item.code === 'TRACY_INTEGRATION_OVERLAY_GENERATED'));

    const unknown = await fetch(base + '/api/v1/projects/missing/tracy/inspect');
    assert.equal(unknown.status, 404);
  } finally {
    await app.close();
  }
});
