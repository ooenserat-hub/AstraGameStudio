const MAX_GROUPS = 100;
const MAX_DEPTH = 8;

export function normalizeHierarchy(scene) {
  if (!scene || !Array.isArray(scene.objects) || ![1, 2, 3].includes(scene.version)) throw new TypeError('Invalid scene document');
  const groups = (scene.groups || []).map((group, index) => ({
    id: group.id, name: group.name, visible: group.visible !== false,
    locked: group.locked === true, parentId: group.parentId ?? null,
    order: Number.isInteger(group.order) ? group.order : index,
  }));
  return {
    ...scene, version: 3, groups,
    objects: scene.objects.map((object, index) => ({
      ...object, groupId: object.groupId ?? null,
      order: Number.isInteger(object.order) ? object.order : index,
    })),
  };
}

export function validateHierarchy(scene) {
  if (!scene || scene.version !== 3 || !Array.isArray(scene.groups) || !Array.isArray(scene.objects)) throw new TypeError('Invalid hierarchy document');
  if (scene.groups.length > MAX_GROUPS || scene.objects.length > 500) throw new RangeError('Scene hierarchy limit exceeded');
  const groups = new Map();
  for (const group of scene.groups) {
    if (!group || typeof group.id !== 'string' || !group.id || group.id.length > 80 || groups.has(group.id) ||
        typeof group.name !== 'string' || !group.name.trim() || group.name.length > 60 ||
        typeof group.visible !== 'boolean' || typeof group.locked !== 'boolean' ||
        !(group.parentId === null || typeof group.parentId === 'string') ||
        !Number.isInteger(group.order) || group.order < 0 || group.order > 10000) throw new TypeError('Invalid hierarchy group');
    groups.set(group.id, group);
  }
  const objectIds = new Set();
  for (const object of scene.objects) {
    if (!object || typeof object.id !== 'string' || !object.id || objectIds.has(object.id) ||
        !(object.groupId === null || groups.has(object.groupId)) ||
        !Number.isInteger(object.order) || object.order < 0 || object.order > 10000) throw new TypeError('Invalid hierarchy object');
    objectIds.add(object.id);
  }
  for (const group of scene.groups) {
    if (group.parentId !== null && !groups.has(group.parentId)) throw new TypeError('Unknown parent group');
    const seen = new Set([group.id]);
    let parentId = group.parentId, depth = 1;
    while (parentId !== null) {
      if (seen.has(parentId)) throw new TypeError('Hierarchy cycle detected');
      seen.add(parentId);
      const parent = groups.get(parentId);
      if (!parent) throw new TypeError('Unknown parent group');
      parentId = parent.parentId;
      if (++depth > MAX_DEPTH) throw new RangeError('Hierarchy depth limit exceeded');
    }
  }
  return true;
}

export function createNestedGroup(scene, name = 'Group', parentId = null) {
  if (scene.version !== 3) throw new TypeError('Normalize scene to v3 first');
  if (scene.groups.length >= MAX_GROUPS) throw new RangeError('Group limit reached');
  if (parentId !== null && !scene.groups.some(group => group.id === parentId)) throw new TypeError('Unknown parent group');
  const id = 'group-' + globalThis.crypto.randomUUID();
  const siblings = scene.groups.filter(group => group.parentId === parentId);
  scene.groups.push({ id, name: String(name).trim().slice(0, 60) || 'Group', visible: true, locked: false, parentId, order: siblings.length });
  try { validateHierarchy(scene); } catch (error) { scene.groups.pop(); throw error; }
  return id;
}

export function moveGroup(scene, groupId, parentId, order = 0) {
  const group = scene.groups.find(item => item.id === groupId);
  if (!group || (parentId !== null && !scene.groups.some(item => item.id === parentId))) return false;
  if (groupId === parentId) throw new TypeError('A group cannot parent itself');
  const previous = { parentId: group.parentId, order: group.order };
  group.parentId = parentId;
  group.order = Math.max(0, Math.min(10000, Math.trunc(order)));
  try { validateHierarchy(scene); }
  catch (error) { Object.assign(group, previous); throw error; }
  return true;
}

export function hierarchyState(scene, object) {
  let group = scene.groups.find(item => item.id === object.groupId) || null;
  let visible = true, locked = false;
  const seen = new Set();
  while (group) {
    if (seen.has(group.id)) throw new TypeError('Hierarchy cycle detected');
    seen.add(group.id);
    visible = visible && group.visible;
    locked = locked || group.locked;
    group = group.parentId ? scene.groups.find(item => item.id === group.parentId) : null;
  }
  return { visible, locked };
}

export function orderedObjects(scene) {
  const depth = groupId => {
    let value = 0, group = scene.groups.find(item => item.id === groupId);
    while (group) { value++; group = group.parentId ? scene.groups.find(item => item.id === group.parentId) : null; }
    return value;
  };
  return [...scene.objects].sort((a, b) => a.order - b.order || depth(a.groupId) - depth(b.groupId));
}

export function setObjectSelection(scene, ids) {
  const wanted = new Set(ids);
  if ([...wanted].some(id => !scene.objects.some(object => object.id === id))) throw new TypeError('Unknown object in selection');
  return scene.objects.filter(object => wanted.has(object.id));
}
