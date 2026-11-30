import test from 'node:test';
import assert from 'node:assert/strict';
import { SceneTransactionEngine, SceneTransactionError } from '../Games/SceneRuntime/scene-transactions.mjs';

const fixture = () => ({
  version: 3,
  width: 900,
  height: 560,
  background: '#182235',
  groups: [
    { id: 'root', name: 'Root', visible: true, locked: false, parentId: null, order: 0 },
    { id: 'child', name: 'Child', visible: true, locked: false, parentId: 'root', order: 0 },
  ],
  objects: [
    { id: 'a', type: 'rect', x: 0, y: 0, width: 20, height: 20, color: '#112233', groupId: 'child', order: 0 },
    { id: 'b', type: 'rect', x: 30, y: 0, width: 20, height: 20, color: '#112233', groupId: null, order: 1 },
  ],
});

const transaction = (id, operations, expectedRevision = 0) => ({ id, operations, expectedRevision });

test('commits multiple operations atomically and advances one revision', () => {
  const engine = new SceneTransactionEngine(fixture());
  const result = engine.execute(transaction('tx-1', [
    { type: 'SET_GROUP_STATE', groupId: 'root', patch: { visible: false } },
    { type: 'REORDER_OBJECT', objectId: 'b', order: 7 },
    { type: 'MOVE_OBJECT', objectId: 'b', groupId: 'child' },
  ]));
  assert.equal(result.committed, true);
  assert.equal(result.revision, 1);
  assert.equal(result.scene.groups[0].visible, false);
  assert.equal(result.scene.objects[1].order, 7);
  assert.equal(result.scene.objects[1].groupId, 'child');
  assert.equal(engine.revision, 1);
});

test('rejects a failing operation without partially changing the committed scene', () => {
  const engine = new SceneTransactionEngine(fixture());
  const before = engine.getSnapshot();
  assert.throws(() => engine.execute(transaction('tx-atomic', [
    { type: 'SET_GROUP_STATE', groupId: 'root', patch: { visible: false } },
    { type: 'MOVE_OBJECT', objectId: 'missing', groupId: null },
  ])), /Unknown object/);
  assert.deepEqual(engine.getSnapshot(), before);
  assert.equal(engine.getJournal().length, 0);
});

test('rejects stale revisions and does not change scene state', () => {
  const engine = new SceneTransactionEngine(fixture());
  engine.execute(transaction('tx-first', [{ type: 'REORDER_OBJECT', objectId: 'a', order: 2 }], 0));
  assert.throws(() => engine.execute(transaction('tx-stale', [{ type: 'REORDER_OBJECT', objectId: 'a', order: 3 }], 0)),
    error => error instanceof SceneTransactionError && error.code === 'SCENE_REVISION_CONFLICT');
  assert.equal(engine.getSnapshot().scene.objects[0].order, 2);
  assert.equal(engine.revision, 1);
});

test('makes transaction IDs idempotent and rejects key reuse with different payloads', () => {
  const engine = new SceneTransactionEngine(fixture());
  const first = engine.execute(transaction('tx-idempotent', [{ type: 'REORDER_OBJECT', objectId: 'a', order: 4 }]));
  const duplicate = engine.execute(transaction('tx-idempotent', [{ type: 'REORDER_OBJECT', objectId: 'a', order: 4 }], 0));
  assert.equal(duplicate.duplicate, true);
  assert.equal(engine.revision, 1);
  assert.deepEqual(duplicate.scene, first.scene);
  assert.throws(() => engine.execute(transaction('tx-idempotent', [{ type: 'REORDER_OBJECT', objectId: 'a', order: 5 }], 1)),
    error => error.code === 'SCENE_IDEMPOTENCY_CONFLICT');
});

test('rejects a cycle-causing group move atomically', () => {
  const engine = new SceneTransactionEngine(fixture());
  assert.throws(() => engine.execute(transaction('tx-cycle', [
    { type: 'MOVE_GROUP', groupId: 'root', parentId: 'child', order: 0 },
  ])), /cycle/i);
  assert.equal(engine.getSnapshot().scene.groups[0].parentId, null);
  assert.equal(engine.revision, 0);
});

test('undo and redo restore snapshots while revisions remain monotonic', () => {
  const engine = new SceneTransactionEngine(fixture());
  engine.execute(transaction('tx-change', [{ type: 'SET_GROUP_STATE', groupId: 'root', patch: { locked: true } }]));
  const undone = engine.undo();
  assert.equal(undone.changed, true);
  assert.equal(undone.revision, 2);
  assert.equal(undone.scene.groups[0].locked, false);
  const redone = engine.redo();
  assert.equal(redone.changed, true);
  assert.equal(redone.revision, 3);
  assert.equal(redone.scene.groups[0].locked, true);
  assert.equal(engine.undo().revision, 4);
  assert.equal(engine.undo().changed, false);
});

test('ungroup promotes child groups and objects without deleting them', () => {
  const engine = new SceneTransactionEngine(fixture());
  const result = engine.execute(transaction('tx-ungroup', [
    { type: 'UNGROUP', groupId: 'root' },
  ]));
  assert.deepEqual(result.scene.groups, [
    { id: 'child', name: 'Child', visible: true, locked: false, parentId: null, order: 0 },
  ]);
  assert.equal(result.scene.objects[0].groupId, 'child');
  assert.equal(result.scene.objects.length, 2);
});

test('refuses to delete a non-empty group instead of silently dropping its children', () => {
  const engine = new SceneTransactionEngine(fixture());
  assert.throws(() => engine.execute(transaction('tx-delete-non-empty', [
    { type: 'DELETE_GROUP', groupId: 'root' },
  ])), error => error.code === 'SCENE_GROUP_NOT_EMPTY');
  assert.equal(engine.getSnapshot().scene.groups.length, 2);
  assert.equal(engine.getSnapshot().scene.objects.length, 2);
});

test('supports multi-selection reparenting and notifies observers only after commit', () => {
  const engine = new SceneTransactionEngine(fixture());
  const events = [];
  engine.subscribe(event => events.push(event));
  engine.execute(transaction('tx-multi', [{ type: 'MOVE_OBJECTS', objectIds: ['a', 'b'], groupId: 'root' }]));
  assert.deepEqual(engine.getSnapshot().scene.objects.map(item => item.groupId), ['root', 'root']);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'commit');
  assert.equal(events[0].revision, 1);
});

test('returns defensive snapshots and enforces transaction size and history bounds', () => {
  const engine = new SceneTransactionEngine(fixture(), { historyLimit: 2 });
  const external = engine.getSnapshot();
  external.scene.groups[0].visible = false;
  assert.equal(engine.getSnapshot().scene.groups[0].visible, true);
  assert.throws(() => engine.execute(transaction('tx-too-many', Array.from({ length: 101 }, () => ({ type: 'REORDER_OBJECT', objectId: 'a', order: 1 })))), /operation count/i);
  for (let i = 0; i < 3; i++) engine.execute(transaction('tx-history-' + i, [{ type: 'REORDER_OBJECT', objectId: 'a', order: i + 1 }], i));
  assert.equal(engine.undo().changed, true);
  assert.equal(engine.undo().changed, true);
  assert.equal(engine.undo().changed, false);
});

test('enforces inherited group locks for edits, moves and deletion', () => {
  const scene = fixture();
  scene.groups[0].locked = true;
  const engine = new SceneTransactionEngine(scene);
  for (const operation of [
    { type: 'MOVE_OBJECT', objectId: 'a', groupId: null },
    { type: 'MOVE_OBJECTS', objectIds: ['a', 'b'], groupId: null },
    { type: 'REORDER_OBJECT', objectId: 'a', order: 4 },
    { type: 'DELETE_OBJECT', objectId: 'a' },
    { type: 'MOVE_GROUP', groupId: 'child', parentId: null },
    { type: 'DELETE_GROUP', groupId: 'child' },
  ]) {
    assert.throws(() => engine.execute(transaction('locked-' + operation.type, [operation])), error => error.code === 'SCENE_NODE_LOCKED');
  }
  assert.equal(engine.revision, 0);
  assert.equal(engine.getSnapshot().scene.objects.length, 2);
  const unlock = new SceneTransactionEngine(fixture());
  unlock.execute(transaction('lock-parent', [{ type: 'SET_GROUP_STATE', groupId: 'root', patch: { locked: true } }]));
  assert.throws(() => unlock.execute(transaction('edit-child-under-lock', [{ type: 'SET_GROUP_STATE', groupId: 'child', patch: { visible: false } }], 1)), error => error.code === 'SCENE_NODE_LOCKED');
});

test('handles 1000 sequential transactions with bounded journal and history', () => {
  const engine = new SceneTransactionEngine(fixture());
  for (let index = 0; index < 1000; index += 1) {
    engine.execute(transaction('stress-' + index, [
      { type: 'REORDER_OBJECT', objectId: 'a', order: index },
    ], index));
  }
  assert.equal(engine.revision, 1000);
  assert.equal(engine.getSnapshot().scene.objects[0].order, 999);
  assert.equal(engine.getJournal().length, 500);
  for (let index = 0; index < 100; index += 1) assert.equal(engine.undo().changed, true);
  assert.equal(engine.undo().changed, false);
  assert.equal(engine.getSnapshot().scene.objects[0].order, 899);
});

test('creates scene objects and applies validated property patches atomically', () => {
  const engine = new SceneTransactionEngine(fixture());
  const result = engine.execute(transaction('tx-create-object', [
    { type: 'CREATE_OBJECT', object: { id: 'new-shape', type: 'triangle', x: 100, y: 100, width: 50, height: 40, color: '#abcdef' } },
    { type: 'SET_OBJECT_PROPERTIES', objectId: 'new-shape', patch: { x: 120, y: 130, color: '#123456' } },
  ]));
  const created = result.scene.objects.find(item => item.id === 'new-shape');
  assert.equal(created.x, 120);
  assert.equal(created.y, 130);
  assert.equal(created.color, '#123456');
  const before = engine.getSnapshot();
  assert.throws(() => engine.execute(transaction('tx-invalid-patch', [
    { type: 'SET_OBJECT_PROPERTIES', objectId: 'new-shape', patch: { width: 5000 } },
  ], 1)), /valid scene bounds/);
  assert.deepEqual(engine.getSnapshot(), before);
});

test('applies multi-object transform patches atomically in a single transaction', () => {
  const engine = new SceneTransactionEngine(fixture());
  const result = engine.execute(transaction('tx-batch-transform', [{
    type: 'SET_OBJECT_PROPERTIES_BATCH',
    items: [
      { objectId: 'a', patch: { x: 50, y: 60 } },
      { objectId: 'b', patch: { x: 80, y: 90 } },
    ],
  }]));
  assert.deepEqual(result.scene.objects.map(item => [item.x,item.y]), [[50,60],[80,90]]);
  const before = engine.getSnapshot();
  assert.throws(() => engine.execute(transaction('tx-batch-invalid', [{
    type: 'SET_OBJECT_PROPERTIES_BATCH',
    items: [ { objectId:'a', patch:{x:10} }, { objectId:'b', patch:{x:5000} } ],
  }], 1)), /valid scene bounds/);
  assert.deepEqual(engine.getSnapshot(), before);
});

test('creates a group around selected objects and enforces inherited locks', () => {
  const engine = new SceneTransactionEngine(fixture());
  const created = engine.execute(transaction('tx-create-group', [
    { type: 'CREATE_GROUP', group: { id: 'new-group', name: 'Selection' }, objectIds: ['a', 'b'] },
  ]));
  assert.deepEqual(created.scene.objects.map(item => item.groupId), ['new-group', 'new-group']);
  engine.execute(transaction('tx-lock-new-group', [
    { type: 'SET_GROUP_STATE', groupId: 'new-group', patch: { locked: true } },
  ], 1));
  assert.throws(() => engine.execute(transaction('tx-edit-locked-member', [
    { type: 'SET_OBJECT_PROPERTIES', objectId: 'a', patch: { x: 10 } },
  ], 2)), error => error.code === 'SCENE_NODE_LOCKED');
});

test('reorders all objects in one validated transaction', () => {
  const engine = new SceneTransactionEngine(fixture());
  const result = engine.execute(transaction('tx-reorder-all', [
    { type: 'REORDER_OBJECTS', objectIds: ['b', 'a'] },
  ]));
  assert.deepEqual(result.scene.objects.map(item => item.id), ['b', 'a']);
  assert.deepEqual(result.scene.objects.map(item => item.order), [0, 1]);
});

test('keeps the event listener from breaking a committed transaction', () => {
  const engine = new SceneTransactionEngine(fixture());
  engine.subscribe(() => { throw new Error('observer failure'); });
  const result = engine.execute(transaction('tx-listener', [{ type: 'REORDER_OBJECT', objectId: 'a', order: 9 }]));
  assert.equal(result.committed, true);
  assert.equal(engine.getSnapshot().scene.objects[0].order, 9);
});
