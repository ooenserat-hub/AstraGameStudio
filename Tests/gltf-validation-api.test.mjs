import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('Astra discovery API runs Khronos glTF validation inside the project boundary', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-gltf-api-'));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'projects'),
    port: 0,
  });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  const call = async (route, method = 'GET', body) => fetch(base + route, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    const projectResponse = await call('/api/v1/projects', 'POST', { name: 'GLTF Quality Gate' });
    assert.equal(projectResponse.status, 201);
    const project = (await projectResponse.json()).project;
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'valid.gltf'), JSON.stringify({ asset: { version: '2.0' } }));
    await writeFile(path.join(project.directory, 'Assets', 'invalid.gltf'), JSON.stringify({ asset: { version: '1.0' } }));
    await writeFile(path.join(project.directory, 'Assets', 'valid.obj'), 'o ignored\n');

    const validResponse = await call('/api/v1/discovery/validate-model', 'POST', {
      projectId: project.id, relativePath: 'Assets/valid.gltf',
    });
    assert.equal(validResponse.status, 200);
    const valid = (await validResponse.json()).validation;
    assert.equal(valid.passed, true);
    assert.equal(valid.issues.errors, 0);
    assert.equal(valid.validator.name, 'Khronos glTF Validator');
    assert.equal(valid.validator.license, 'Apache-2.0');

    const invalidResponse = await call('/api/v1/discovery/validate-model', 'POST', {
      projectId: project.id, relativePath: 'Assets/invalid.gltf',
    });
    assert.equal(invalidResponse.status, 200);
    const invalid = (await invalidResponse.json()).validation;
    assert.equal(invalid.passed, false);
    assert.ok(invalid.issues.errors > 0);
    assert.ok(invalid.messages.some(message => message.code === 'UNKNOWN_ASSET_MAJOR_VERSION'));
    const taskCreate = await call('/api/v1/tasks', 'POST', {
      projectId: project.id,
      title: 'Validate imported character asset',
      taskType: 'validate-gltf-asset',
      input: { relativePath: 'Assets/valid.gltf' },
    });
    assert.equal(taskCreate.status, 201);
    const task = (await taskCreate.json()).task;
    const taskRun = await call('/api/v1/tasks/' + task.id + '/execute', 'POST', {});
    assert.equal(taskRun.status, 200);
    const taskResult = await taskRun.json();
    assert.equal(taskResult.status, 'completed');
    assert.equal(taskResult.result.qualityGate, 'PASSED');
    assert.match(taskResult.result.nextAction, /downstream import/);

    const invalidTaskCreate = await call('/api/v1/tasks', 'POST', {
      projectId: project.id,
      title: 'Reject invalid model asset',
      taskType: 'validate-gltf-asset',
      input: { relativePath: 'Assets/invalid.gltf' },
    });
    assert.equal(invalidTaskCreate.status, 201);
    const invalidTask = (await invalidTaskCreate.json()).task;
    const invalidTaskRun = await call('/api/v1/tasks/' + invalidTask.id + '/execute', 'POST', {});
    assert.equal(invalidTaskRun.status, 200);
    const invalidTaskResult = await invalidTaskRun.json();
    assert.equal(invalidTaskResult.result.qualityGate, 'FAILED');
    assert.match(invalidTaskResult.result.nextAction, /Block downstream import/);


    assert.equal((await call('/api/v1/discovery/validate-model', 'POST', {
      projectId: project.id, relativePath: '../outside.gltf',
    })).status, 400);
    assert.equal((await call('/api/v1/discovery/validate-model', 'POST', {
      projectId: 'missing', relativePath: 'Assets/valid.gltf',
    })).status, 404);
    assert.equal((await call('/api/v1/discovery/validate-model', 'POST', {
      projectId: project.id, relativePath: 'Assets/valid.obj',
    })).status, 400);
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});
