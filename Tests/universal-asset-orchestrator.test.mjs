import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { UniversalAssetOrchestrator } from '../Platform/Engines/universal-asset-orchestrator.mjs';
import { createAstraApi } from '../Platform/Api/server.mjs';

function sourceSnapshot(relativePath) {
  return { relativePath, metadata: { sizeBytes: 1, integrity: { algorithm: 'sha256', digest: 'a'.repeat(64), verifiedDuringRead: true } } };
}

test('orchestrator runs deterministic Blender-to-Godot stages and records lineage', async () => {
  const calls = [];
  const orchestrator = new UniversalAssetOrchestrator({
    blenderAdapter: { async exportGlb(input) { calls.push(['blender', input.outputPath]); return { passed: true, version: '5.1.2' }; } },
    godotAdapter: { async executeProject(input) { calls.push(['godot', input.operation]); return { passed: true, operation: input.operation }; } },
    captureSource: async (_project, sourcePath) => sourceSnapshot(sourcePath),
    persistTransformation: async input => ({ lineage: [{ sourcePath: input.sourcePath, derivedPath: input.derivedPaths[0] }] }),
  });
  const result = await orchestrator.run({
    project: { id: 'project-1', directory: 'C:/workspace/project' },
    runId: 'pipeline-1',
    stages: [
      { id: 'export-model', type: 'blender-export-glb', inputPath: 'Assets/hero.blend', outputPath: 'Assets/hero.glb' },
      { id: 'godot-import', type: 'godot-import' },
    ],
  });
  assert.equal(result.status, 'completed');
  assert.equal(result.passedCount, 2);
  assert.deepEqual(calls, [['blender', 'Assets/hero.glb'], ['godot', 'import']]);
  assert.equal(result.stages[0].assetRegistration.lineage[0].derivedPath, 'Assets/hero.glb');
});

test('orchestrator stops after a failed stage and marks remaining work skipped', async () => {
  const calls = [];
  const orchestrator = new UniversalAssetOrchestrator({
    blenderAdapter: { async exportGlb() { calls.push('blender'); return { passed: false, blocked: true, error: 'BLENDER_NOT_INSTALLED' }; } },
    godotAdapter: { async executeProject() { calls.push('godot'); return { passed: true }; } },
    captureSource: async (_project, sourcePath) => sourceSnapshot(sourcePath),
    persistTransformation: async () => { throw new Error('must not persist failed output'); },
  });
  const result = await orchestrator.run({
    project: { id: 'project-1', directory: 'C:/workspace/project' },
    stages: [
      { id: 'export-model', type: 'blender-export-glb', inputPath: 'Assets/hero.blend', outputPath: 'Assets/hero.glb' },
      { id: 'godot-import', type: 'godot-import' },
    ],
  });
  assert.equal(result.status, 'blocked');
  assert.equal(result.blockedCount, 1);
  assert.equal(result.skippedCount, 1);
  assert.deepEqual(calls, ['blender']);
  assert.equal(result.stages[1].status, 'skipped');
});

test('orchestrator validates the entire plan before running any stage', async () => {
  let calls = 0;
  const orchestrator = new UniversalAssetOrchestrator({
    blenderAdapter: { async exportGlb() { calls += 1; return { passed: true }; } },
    captureSource: async () => sourceSnapshot('Assets/a.blend'),
    persistTransformation: async () => ({}),
  });
  await assert.rejects(() => orchestrator.run({
    project: { id: 'project-1', directory: 'C:/workspace/project' },
    stages: [
      { id: 'same', type: 'blender-export-glb', inputPath: 'Assets/a.blend', outputPath: 'Assets/a.glb' },
      { id: 'same', type: 'godot-import' },
    ],
  }), error => error.code === 'ASSET_PIPELINE_PLAN_INVALID');
  assert.equal(calls, 0);
});

test('API and Task Engine persist successful pipeline evidence and preserve partial failure details', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-universal-pipeline-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    blenderEngineAdapter: {
      async exportGlb({ projectDirectory, outputPath }) {
        if (outputPath.includes('blocked')) return { passed: false, blocked: true, error: 'BLENDER_NOT_INSTALLED' };
        const absolute = path.join(projectDirectory, outputPath);
        await mkdir(path.dirname(absolute), { recursive: true });
        await writeFile(absolute, Buffer.from('pipeline-glb'));
        return { passed: true, version: '5.1.2', outputSizeBytes: 12, validation: { passed: true } };
      },
    },
    godotEngineAdapter: {
      async executeProject({ operation }) { return { passed: true, operation, version: '4.4.1' }; },
    },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const call = (route, method = 'GET', body) => fetch(base + route, {
    method, headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    const project = (await (await call('/projects', 'POST', { name: 'Universal Pipeline Fixture' })).json()).project;
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'hero.blend'), 'source model');

    const taskResponse = await call('/tasks', 'POST', {
      projectId: project.id,
      title: 'Run Blender then Godot',
      taskType: 'universal-asset-pipeline',
      input: { stages: [
        { id: 'blender', type: 'blender-export-glb', inputPath: 'Assets/hero.blend', outputPath: 'Assets/task.glb' },
        { id: 'godot', type: 'godot-import' },
      ] },
    });
    const taskText = await taskResponse.text();
    const task = taskText ? JSON.parse(taskText) : {};
    assert.ok(task.task?.id, 'Task creation failed (' + taskResponse.status + '): ' + taskText);
    const executed = await call(`/tasks/${task.task.id}/execute`, 'POST', {});
    assert.equal(executed.status, 200);
    const taskResult = await executed.json();
    assert.equal(taskResult.status, 'completed');
    assert.equal(taskResult.result.status, 'completed');
    assert.equal(taskResult.result.stages.length, 2);

    const direct = await call(`/projects/${project.id}/assets/orchestrate`, 'POST', {
      runId: 'api-pipeline-1',
      stages: [{ id: 'api-blender', type: 'blender-export-glb', inputPath: 'Assets/hero.blend', outputPath: 'Assets/api.glb' }],
    });
    assert.equal(direct.status, 200);
    assert.equal((await direct.json()).pipeline.status, 'completed');

    const blockedTaskResponse = await call('/tasks', 'POST', {
      projectId: project.id,
      title: 'Blocked pipeline',
      taskType: 'universal-asset-pipeline',
      input: { stages: [
        { id: 'blocked-blender', type: 'blender-export-glb', inputPath: 'Assets/hero.blend', outputPath: 'Assets/blocked.glb' },
        { id: 'blocked-godot', type: 'godot-import' },
      ] },
    });
    const blockedTaskText = await blockedTaskResponse.text();
    const blockedTask = blockedTaskText ? JSON.parse(blockedTaskText) : {};
    assert.ok(blockedTask.task?.id, 'Blocked task creation failed (' + blockedTaskResponse.status + '): ' + blockedTaskText);
    const blocked = await (await call(`/tasks/${blockedTask.task.id}/execute`, 'POST', {})).json();
    assert.equal(blocked.status, 'failed');
    assert.equal(blocked.error.code, 'ASSET_PIPELINE_BLOCKED');
    assert.equal(blocked.error.details.stages[0].status, 'blocked');
    assert.equal(blocked.error.details.stages[1].status, 'skipped');

    const lineage = await (await call(`/assets/lineage?projectId=${project.id}`)).json();
    assert.equal(lineage.items.length, 2);
    assert.ok(lineage.items.some(item => item.derived_path === 'Assets/task.glb'));
    assert.ok(lineage.items.some(item => item.derived_path === 'Assets/api.glb'));
  } finally {
    await app.close();
  }
});


test('durable pipeline resume skips hash-verified successful stages and retries only failed stages', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-pipeline-resume-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let blenderCalls = 0;
  let godotCalls = 0;
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    blenderEngineAdapter: {
      async exportGlb({ projectDirectory, outputPath }) {
        blenderCalls++;
        const absolute = path.join(projectDirectory, outputPath);
        await mkdir(path.dirname(absolute), { recursive: true });
        await writeFile(absolute, Buffer.from('stable-resumable-glb'));
        return { passed: true, version: '5.1.2', outputSizeBytes: 20, validation: { passed: true } };
      },
    },
    godotEngineAdapter: {
      async executeProject({ operation }) {
        godotCalls++;
        if (godotCalls === 1) return { passed: false, blocked: true, error: 'GODOT_RUNTIME_TEMPORARILY_BLOCKED' };
        return { passed: true, operation, version: '4.4.1' };
      },
    },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const call = (route, method = 'GET', body) => fetch(base + route, {
    method, headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    const project = (await (await call('/projects', 'POST', { name: 'Resumable Pipeline Fixture' })).json()).project;
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'source.blend'), 'source model');
    const route = `/projects/${project.id}/assets/orchestrate`;
    const body = {
      runId: 'durable-resume-run-1',
      stages: [
        { id: 'blender', type: 'blender-export-glb', inputPath: 'Assets/source.blend', outputPath: 'Assets/resume.glb' },
        { id: 'godot', type: 'godot-import' },
      ],
    };
    const first = await call(route, 'POST', body);
    assert.equal(first.status, 422);
    const firstResult = (await first.json()).pipeline;
    assert.equal(firstResult.status, 'blocked');
    assert.equal(firstResult.stages[0].status, 'passed');
    assert.equal(firstResult.stages[0].outputManifest.length, 1);
    assert.equal(firstResult.stages[1].status, 'blocked');
    assert.equal(blenderCalls, 1);
    assert.equal(godotCalls, 1);

    const persisted = await (await call(`/projects/${project.id}/assets/pipelines/durable-resume-run-1`)).json();
    assert.equal(persisted.pipeline.stages[0].status, 'passed');
    assert.equal(persisted.pipeline.stages[0].outputManifest[0].sha256.length, 64);

    const resumed = await call(route, 'POST', { ...body, resume: true, retryFailed: true });
    assert.equal(resumed.status, 200);
    const finalPipeline = (await resumed.json()).pipeline;
    assert.equal(finalPipeline.status, 'completed');
    assert.equal(finalPipeline.stages[0].resumed, true);
    assert.equal(finalPipeline.stages[1].status, 'passed');
    assert.equal(blenderCalls, 1, 'previously completed Blender export must not run again');
    assert.equal(godotCalls, 2, 'only the failed Godot import stage should be retried');

    const finalRecord = await (await call(`/projects/${project.id}/assets/pipelines/durable-resume-run-1`)).json();
    assert.equal(finalRecord.pipeline.status, 'completed');
    assert.deepEqual(finalRecord.pipeline.stages.map(stage => stage.status), ['passed', 'passed']);

    await writeFile(path.join(project.directory, 'Assets', 'resume.glb'), Buffer.from('tampered output'));
    const changedOutput = await call(route, 'POST', { ...body, resume: true, retryFailed: true });
    assert.equal(changedOutput.status, 422);
    const blockedRecord = (await changedOutput.json()).pipeline;
    assert.equal(blockedRecord.status, 'blocked');
    assert.equal(blockedRecord.stages[0].status, 'blocked');
    assert.equal(blockedRecord.stages[0].error.code, 'PIPELINE_OUTPUT_CHANGED_SINCE_COMPLETION');
    assert.equal(blenderCalls, 1, 'tampered output must never trigger an automatic overwrite or re-export');
    assert.equal(godotCalls, 2, 'downstream stages must remain stopped after output-integrity failure');
  } finally {
    await app.close();
  }
});
