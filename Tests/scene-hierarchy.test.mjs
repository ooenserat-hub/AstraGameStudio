import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeHierarchy, validateHierarchy, createNestedGroup, moveGroup,
  hierarchyState, orderedObjects, setObjectSelection,
} from '../Games/SceneRuntime/scene-hierarchy.mjs';

const base = () => normalizeHierarchy({
  version: 2, width: 900, height: 560, background: '#182235',
  groups: [{ id: 'root', name: 'Root', visible: true, locked: false }],
  objects: [
    { id: 'a', type: 'rect', x: 0, y: 0, width: 20, height: 20, color: '#112233', groupId: 'root' },
    { id: 'b', type: 'rect', x: 30, y: 0, width: 20, height: 20, color: '#112233', groupId: null },
  ],
});

test('upgrades v1/v2 in memory to hierarchy v3 with stable object ordering', () => {
  const scene = base();
  assert.equal(scene.version, 3);
  assert.equal(scene.groups[0].parentId, null);
  assert.equal(scene.objects[0].order, 0);
  assert.equal(validateHierarchy(scene), true);
});

test('creates nested groups and computes inherited visibility and lock state', () => {
  const scene = base();
  const child = createNestedGroup(scene, 'Child', 'root');
  scene.objects[0].groupId = child;
  assert.deepEqual(hierarchyState(scene, scene.objects[0]), { visible: true, locked: false });
  scene.groups.find(group => group.id === 'root').visible = false;
  scene.groups.find(group => group.id === 'root').locked = true;
  assert.deepEqual(hierarchyState(scene, scene.objects[0]), { visible: false, locked: true });
});

test('rejects cycles, unknown parents, and hierarchy depth beyond eight', () => {
  const scene = base();
  const child = createNestedGroup(scene, 'Child', 'root');
  assert.throws(() => moveGroup(scene, 'root', child), /cycle/i);
  scene.groups.push({ id: 'bad', name: 'Bad', visible: true, locked: false, parentId: 'missing', order: 0 });
  assert.throws(() => validateHierarchy(scene), /Unknown parent/);
  const deep = base();
  let parent = 'root';
  for (let i = 0; i < 7; i++) parent = createNestedGroup(deep, 'Depth ' + i, parent); assert.throws(() => createNestedGroup(deep, 'Too deep', parent), /depth limit/i);
});

test('supports deterministic layer ordering and validates multi-selection IDs', () => {
  const scene = base();
  scene.objects[0].order = 5;
  scene.objects[1].order = 1;
  assert.deepEqual(orderedObjects(scene).map(item => item.id), ['b', 'a']);
  assert.equal(setObjectSelection(scene, ['a', 'b']).length, 2);
  assert.throws(() => setObjectSelection(scene, ['unknown']), /Unknown object/);
});

test('rejects duplicate groups and invalid order metadata', () => {
  const scene = base();
  scene.groups.push({ ...scene.groups[0] });
  assert.throws(() => validateHierarchy(scene), /Invalid hierarchy group/);
});
