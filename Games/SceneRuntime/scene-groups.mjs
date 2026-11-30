export function normalizeScene(scene) {
  if (!scene || typeof scene !== 'object' || !Array.isArray(scene.objects)) throw new TypeError('Invalid scene document');
  if (scene.version !== 1 && scene.version !== 2) throw new TypeError('Unsupported scene version');
  if (scene.version === 1) return { ...scene, version: 2, groups: [], objects: scene.objects.map(item => ({ ...item, groupId: null })) };
  return { ...scene, groups: Array.isArray(scene.groups) ? scene.groups.map(group => ({ visible: true, locked: false, ...group })) : [], objects: scene.objects.map(item => ({ ...item, groupId: item.groupId ?? null })) };
}

export function createGroup(scene, objectIds, name = 'Group') {
  const ids = [...new Set(objectIds)];
  if (ids.length < 1) throw new TypeError('Select at least one object');
  const selected = scene.objects.filter(item => ids.includes(item.id));
  if (selected.length !== ids.length) throw new TypeError('Unknown object in group selection');
  const groupId = 'group-' + globalThis.crypto.randomUUID();
  scene.groups ??= [];
  scene.groups.push({ id: groupId, name: String(name).trim().slice(0, 60) || 'Group', visible: true, locked: false });
  for (const item of selected) item.groupId = groupId;
  return groupId;
}

export function ungroup(scene, groupId) {
  const index = scene.groups?.findIndex(group => group.id === groupId) ?? -1;
  if (index < 0) return false;
  scene.groups.splice(index, 1);
  for (const item of scene.objects) if (item.groupId === groupId) item.groupId = null;
  return true;
}

export function setGroupState(scene, groupId, patch) {
  const group = scene.groups?.find(item => item.id === groupId);
  if (!group) return false;
  if (patch.visible !== undefined) group.visible = Boolean(patch.visible);
  if (patch.locked !== undefined) group.locked = Boolean(patch.locked);
  if (patch.name !== undefined) group.name = String(patch.name).trim().slice(0, 60) || group.name;
  return true;
}

export function groupForObject(scene, object) {
  return scene.groups?.find(group => group.id === object.groupId) ?? null;
}

export function groupMembers(scene, groupId) {
  return scene.objects.filter(item => item.groupId === groupId);
}
