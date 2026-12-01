import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('Astra API exposes and task engine loads imported open-source production capabilities', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-capability-api-'));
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
    const listResponse = await call('/api/v1/capabilities');
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json();
    assert.equal(list.items.length, 16);
    assert.equal(list.integration.integrationId, 'openaigamesdesigner');
    assert.equal(list.integration.runtimePolicy.externalProvidersEnabledByDefault, false);

    const skillResponse = await call('/api/v1/capabilities/game-animation-pipeline');
    assert.equal(skillResponse.status, 200);
    const skill = await skillResponse.json();
    assert.equal(skill.id, 'game-animation-pipeline');
    assert.match(skill.instructions, /animation|motion|pipeline/i);

    assert.equal((await call('/api/v1/capabilities/not-a-real-skill')).status, 404);

    const workflowResponse = await call('/api/v1/workflows');
    assert.equal(workflowResponse.status, 200);
    const workflows = await workflowResponse.json();
    assert.equal(workflows.items.length, 5);
    const delivery = await call('/api/v1/workflows/delivery');
    assert.equal(delivery.status, 200);
    assert.match((await delivery.json()).instructions, /delivery|package|deliver/i);

    const projectResponse = await call('/api/v1/projects', 'POST', { name: 'Capability Integration Test' });
    assert.equal(projectResponse.status, 201);
    const project = (await projectResponse.json()).project;
    const taskResponse = await call('/api/v1/tasks', 'POST', {
      projectId: project.id,
      title: 'Load character production specialist',
      taskType: 'production-capability-context',
      input: { capabilityId: 'game-character-art', brief: 'Create a low-poly stylized hero character.' },
    });
    assert.equal(taskResponse.status, 201);
    const task = (await taskResponse.json()).task;
    const executionResponse = await call('/api/v1/tasks/' + task.id + '/execute', 'POST', {});
    assert.equal(executionResponse.status, 200);
    const execution = await executionResponse.json();
    assert.equal(execution.status, 'completed');
    assert.equal(execution.result.capability.id, 'game-character-art');
    assert.match(execution.result.instructions, /character|rig|model|art/i);
    assert.equal(execution.result.handoff.state, 'READY_FOR_AGENT');
    assert.equal(execution.result.handoff.externalProvidersEnabled, false);
    const runs = await call('/api/v1/agent-runs?taskId=' + task.id);
    assert.equal(runs.status, 200);
    assert.equal((await runs.json()).items.length, 1);
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});
