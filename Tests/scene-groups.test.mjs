import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeScene, createGroup, ungroup, setGroupState, groupForObject, groupMembers } from '../Games/SceneRuntime/scene-groups.mjs';

const fixture = () => ({ version: 1, width: 900, height: 560, background: '#182235', objects: [
  { id: 'a', type: 'rect', x: 1, y: 2, width: 30, height: 20, color: '#112233' },
  { id: 'b', type: 'circle', x: 40, y: 2, width: 30, height: 20, color: '#112233' },
] });

test('normalizes legacy v1 scenes into v2 without losing object data', () => {
  const old = fixture();
  const next = normalizeScene(old);
  assert.equal(next.version, 2);
  assert.deepEqual(next.groups, []);
  assert.equal(next.objects[0].id, 'a');
  assert.equal(next.objects[0].groupId, null);
  assert.equal(old.version, 1);
});

test('creates groups and resolves members', () => {
  const scene = normalizeScene(fixture());
  const id = createGroup(scene, ['a', 'b'], 'Environment');
  assert.equal(groupMembers(scene, id).length, 2);
  assert.equal(groupForObject(scene, scene.objects[0]).name, 'Environment');
  assert.equal(scene.groups[0].visible, true);
  assert.equal(scene.groups[0].locked, false);
});

test('group state can hide and lock; ungroup clears member references', () => {
  const scene = normalizeScene(fixture());
  const id = createGroup(scene, ['a'], 'Props');
  assert.equal(setGroupState(scene, id, { visible: false, locked: true, name: 'Hidden Props' }), true);
  assert.deepEqual(groupForObject(scene, scene.objects[0]), { id, name: 'Hidden Props', visible: false, locked: true });
  assert.equal(ungroup(scene, id), true);
  assert.equal(scene.objects[0].groupId, null);
  assert.equal(scene.groups.length, 0);
});

test('rejects invalid group selections and ignores unknown state targets', () => {
  const scene = normalizeScene(fixture());
  assert.throws(() => createGroup(scene, [], 'Empty'), TypeError);
  assert.throws(() => createGroup(scene, ['missing'], 'Bad'), TypeError);
  assert.equal(ungroup(scene, 'missing'), false);
  assert.equal(setGroupState(scene, 'missing', { locked: true }), false);
});
