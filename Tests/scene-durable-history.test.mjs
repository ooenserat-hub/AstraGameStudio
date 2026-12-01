import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('durable scene undo and redo survive API restart and preserve monotonic revisions', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-durable-history-'));
  const databasePath = path.join(root, 'db.sqlite');
  const workspaceRoot = path.join(root, 'projects');
  let app;
  const start = async () => {
    app = await createAstraApi({ databasePath, workspaceRoot, port: 0 });
    const address = await app.listen();
    const base = `http://127.0.0.1:${address.port}`;
    return async (route, method = 'GET', body) => fetch(base + route, {
      method, headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  };
  try {
    let call = await start();
    const projectResponse = await call('/api/v1/projects', 'POST', { name: 'Durable History' });
    assert.equal(projectResponse.status, 201);
    const project = (await projectResponse.json()).project;
    const original = { version: 1, width: 900, height: 560, background: '#182235', objects: [
      { id: 'one', type: 'rect', x: 10, y: 10, width: 50, height: 40, color: '#123456' },
    ] };
    const createdResponse = await call('/api/v1/scenes', 'POST', { projectId: project.id, name: 'History Scene', scene: original });
    assert.equal(createdResponse.status, 201);
    const created = (await createdResponse.json()).scene;
    const changed = { ...original, objects: [...original.objects, { id: 'two', type: 'circle', x: 100, y: 80, width: 30, height: 30, color: '#abcdef' }] };
    const updateResponse = await call('/api/v1/scenes/' + created.id, 'PUT', {
      projectId: project.id, name: created.name, scene: changed, expectedRevision: 1,
      transactionId: 'history-update-1',
      operationJournal: [{ revision: 1, kind: 'TRANSACTION', operations: [{ type: 'CREATE_OBJECT', object: { ...changed.objects[1], groupId: null, order: 1 } }] }],
    });
    assert.equal(updateResponse.status, 200);
    assert.equal((await updateResponse.json()).scene.revision, 2);
    let state = await (await call('/api/v1/scenes/' + created.id + '/history?projectId=' + project.id)).json();
    assert.equal(state.canUndo, true);
    assert.equal(state.canRedo, false);

    await app.close();
    call = await start();
    state = await (await call('/api/v1/scenes/' + created.id + '/history?projectId=' + project.id)).json();
    assert.equal(state.canUndo, true, 'undo availability persists after API restart');
    const undoResponse = await call('/api/v1/scenes/' + created.id + '/history', 'POST', {
      projectId: project.id, action: 'undo', expectedRevision: 2, transactionId: 'durable-undo-1',
    });
    assert.equal(undoResponse.status, 200);
    const undone = (await undoResponse.json()).scene;
    assert.equal(undone.revision, 3);
    assert.deepEqual(undone.scene.objects.map(item => item.id), ['one']);
    state = await (await call('/api/v1/scenes/' + created.id + '/history?projectId=' + project.id)).json();
    assert.equal(state.canUndo, false);
    assert.equal(state.canRedo, true);

    await app.close();
    call = await start();
    state = await (await call('/api/v1/scenes/' + created.id + '/history?projectId=' + project.id)).json();
    assert.equal(state.canRedo, true, 'redo availability persists after another restart');
    const redoResponse = await call('/api/v1/scenes/' + created.id + '/history', 'POST', {
      projectId: project.id, action: 'redo', expectedRevision: 3, transactionId: 'durable-redo-1',
    });
    assert.equal(redoResponse.status, 200);
    const redone = (await redoResponse.json()).scene;
    assert.equal(redone.revision, 4);
    assert.deepEqual(redone.scene.objects.map(item => item.id), ['one', 'two']);
    const replay = await call('/api/v1/scenes/' + created.id + '/replay?projectId=' + project.id);
    assert.equal(replay.status, 200, JSON.stringify(await replay.clone().json()));
    assert.equal((await replay.json()).valid, true);
    const branchScene = { ...changed, objects: [...changed.objects, { id:'three', type:'triangle', x:180, y:140, width:25, height:25, color:'#334455' }] };
    const branchSave = await call('/api/v1/scenes/' + created.id, 'PUT', { projectId:project.id, name:created.name, scene:branchScene, expectedRevision:4, transactionId:'history-branch-1', operationJournal:[{revision:1,kind:'TRANSACTION',operations:[{type:'CREATE_OBJECT',object:{...branchScene.objects[2],groupId:null,order:2}}]}] });
    assert.equal(branchSave.status,200);
    const branchState = await (await call('/api/v1/scenes/' + created.id + '/history?projectId=' + project.id)).json();
    assert.equal(branchState.canRedo,false,'a new saved edit clears the durable redo branch');
    const stale = await call('/api/v1/scenes/' + created.id + '/history', 'POST', {
      projectId: project.id, action: 'undo', expectedRevision: 3, transactionId: 'stale-undo',
    });
    assert.equal(stale.status, 409);
  } finally {
    if (app) await app.close();
    await rm(root, { recursive: true, force: true });
  }
});
