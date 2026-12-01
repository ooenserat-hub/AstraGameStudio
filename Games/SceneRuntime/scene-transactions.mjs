import { normalizeHierarchy, validateHierarchy, moveGroup, hierarchyState } from './scene-hierarchy.mjs';

const MAX_OPERATIONS = 100;
const MAX_HISTORY = 100;
const MAX_JOURNAL = 500;
const MAX_IDEMPOTENCY_KEYS = 1000;

export class SceneTransactionError extends Error {
  constructor(message, code = 'SCENE_TRANSACTION_REJECTED') {
    super(message);
    this.name = 'SceneTransactionError';
    this.code = code;
  }
}

function clone(value) {
  return structuredClone(value);
}

function requireId(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 80) {
    throw new SceneTransactionError(`Invalid ${label}`);
  }
  return value;
}

function findById(items, id, label) {
  const item = items.find(entry => entry.id === id);
  if (!item) throw new SceneTransactionError(`Unknown ${label}: ${id}`, 'SCENE_REFERENCE_NOT_FOUND');
  return item;
}

function assertGroupUnlocked(scene, groupId, action) {
  if (groupId === null || groupId === undefined) return;
  if (hierarchyState(scene, { groupId }).locked) {
    throw new SceneTransactionError(`Cannot ${action}: group ${groupId} is locked`, 'SCENE_NODE_LOCKED');
  }
}

function applyOperation(scene, operation) {
  if (!operation || typeof operation !== 'object' || typeof operation.type !== 'string') {
    throw new SceneTransactionError('Invalid scene operation');
  }

  switch (operation.type) {
    case 'CREATE_OBJECT': {
      const object = operation.object;
      if (!object || typeof object !== 'object' || !['rect','circle','triangle'].includes(object.type) ||
          typeof object.id !== 'string' || !object.id.trim() || object.id.length > 64 ||
          scene.objects.some(item => item.id === object.id) ||
          ![object.x, object.y, object.width, object.height].every(Number.isFinite) ||
          object.width <= 0 || object.height <= 0 || object.x < 0 || object.y < 0 ||
          object.x + object.width > scene.width || object.y + object.height > scene.height ||
          typeof object.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(object.color)) {
        throw new SceneTransactionError('Invalid new scene object');
      }
      const groupId = object.groupId ?? null;
      assertGroupUnlocked(scene, groupId, 'create object in group');
      const order = object.order ?? scene.objects.length;
      if (!Number.isInteger(order) || order < 0 || order > 10000) throw new SceneTransactionError('Invalid object order');
      scene.objects.push({ ...clone(object), groupId, order });
      return;
    }
    case 'MOVE_GROUP': {
      const groupId = requireId(operation.groupId, 'group id');
      const parentId = operation.parentId === null ? null : requireId(operation.parentId, 'parent id');
      const group = findById(scene.groups, groupId, 'group');
      assertGroupUnlocked(scene, group.id, 'move group');
      assertGroupUnlocked(scene, parentId, 'move into group');
      const order = operation.order ?? 0;
      if (!Number.isInteger(order) || order < 0 || order > 10000) throw new SceneTransactionError('Invalid group order');
      if (!moveGroup(scene, groupId, parentId, order)) throw new SceneTransactionError('Group or target parent not found', 'SCENE_REFERENCE_NOT_FOUND');
      return;
    }
    case 'SET_OBJECT_PROPERTIES': {
      const object = findById(scene.objects, requireId(operation.objectId, 'object id'), 'object');
      assertGroupUnlocked(scene, object.groupId, 'edit object');
      const patch = operation.patch;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new SceneTransactionError('Invalid object property patch');
      const allowed = new Set(['x','y','width','height','color']);
      for (const key of Object.keys(patch)) if (!allowed.has(key)) throw new SceneTransactionError('Unsupported object property: ' + key);
      const next = { ...object, ...patch };
      if (![next.x,next.y,next.width,next.height].every(Number.isFinite) || next.x < 0 || next.y < 0 || next.width <= 0 || next.height <= 0 ||
          next.x + next.width > scene.width || next.y + next.height > scene.height ||
          typeof next.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(next.color)) throw new SceneTransactionError('Object properties are outside valid scene bounds');
      Object.assign(object, patch);
      return;
    }
    case 'SET_OBJECT_PROPERTIES_BATCH': {
      if (!Array.isArray(operation.items) || operation.items.length < 1 || operation.items.length > 500) throw new SceneTransactionError('Invalid object property batch');
      const ids = operation.items.map(item => requireId(item?.objectId, 'object id'));
      if (new Set(ids).size !== ids.length) throw new SceneTransactionError('Duplicate object in property batch');
      const updates = operation.items.map(entry => {
        const object = findById(scene.objects, entry.objectId, 'object');
        assertGroupUnlocked(scene, object.groupId, 'edit object');
        const patch = entry.patch;
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new SceneTransactionError('Invalid object property patch');
        const allowed = new Set(['x','y','width','height','color']);
        for (const key of Object.keys(patch)) if (!allowed.has(key)) throw new SceneTransactionError('Unsupported object property: ' + key);
        const next = { ...object, ...patch };
        if (![next.x,next.y,next.width,next.height].every(Number.isFinite) || next.x < 0 || next.y < 0 || next.width <= 0 || next.height <= 0 ||
            next.x + next.width > scene.width || next.y + next.height > scene.height ||
            typeof next.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(next.color)) throw new SceneTransactionError('Object properties are outside valid scene bounds');
        return { object, patch };
      });
      for (const update of updates) Object.assign(update.object, update.patch);
      return;
    }
    case 'MOVE_OBJECT': {
      const object = findById(scene.objects, requireId(operation.objectId, 'object id'), 'object');
      const groupId = operation.groupId === null ? null : requireId(operation.groupId, 'group id');
      assertGroupUnlocked(scene, object.groupId, 'move object from group');
      if (groupId !== null) { findById(scene.groups, groupId, 'group'); assertGroupUnlocked(scene, groupId, 'move object into group'); }
      object.groupId = groupId;
      if (operation.order !== undefined) {
        if (!Number.isInteger(operation.order) || operation.order < 0 || operation.order > 10000) throw new SceneTransactionError('Invalid object order');
        object.order = operation.order;
      }
      return;
    }
    case 'MOVE_OBJECTS': {
      if (!Array.isArray(operation.objectIds) || operation.objectIds.length < 1 || operation.objectIds.length > 500) {
        throw new SceneTransactionError('Invalid multi-object selection');
      }
      const ids = [...new Set(operation.objectIds.map(id => requireId(id, 'object id')))];
      if (ids.length !== operation.objectIds.length) throw new SceneTransactionError('Duplicate object in multi-object selection');
      const groupId = operation.groupId === null ? null : requireId(operation.groupId, 'group id');
      if (groupId !== null) { findById(scene.groups, groupId, 'group'); assertGroupUnlocked(scene, groupId, 'move objects into group'); }
      const selected = ids.map(id => findById(scene.objects, id, 'object'));
      for (const object of selected) {
        assertGroupUnlocked(scene, object.groupId, 'move object from group');
        object.groupId = groupId;
      }
      return;
    }
    case 'CREATE_GROUP': {
      const group = operation.group;
      if (!group || typeof group !== 'object' || typeof group.id !== 'string' || !group.id.trim() || group.id.length > 80 ||
          scene.groups.some(item => item.id === group.id) || typeof group.name !== 'string' || !group.name.trim() || group.name.length > 60) {
        throw new SceneTransactionError('Invalid new scene group');
      }
      const parentId = group.parentId ?? null;
      assertGroupUnlocked(scene, parentId, 'create child group');
      if (parentId !== null) findById(scene.groups, parentId, 'parent group');
      if (!Array.isArray(operation.objectIds) || operation.objectIds.length < 1 || operation.objectIds.length > 500) throw new SceneTransactionError('A group must contain at least one object');
      const ids = [...new Set(operation.objectIds.map(id => requireId(id, 'object id')))];
      if (ids.length !== operation.objectIds.length) throw new SceneTransactionError('Duplicate object in group selection');
      const members = ids.map(id => findById(scene.objects, id, 'object'));
      for (const object of members) { assertGroupUnlocked(scene, object.groupId, 'move object into new group'); }
      const order = group.order ?? scene.groups.filter(item => item.parentId === parentId).length;
      if (!Number.isInteger(order) || order < 0 || order > 10000) throw new SceneTransactionError('Invalid group order');
      scene.groups.push({ id: group.id, name: group.name.trim(), visible: group.visible ?? true, locked: group.locked ?? false, parentId, order });
      for (const object of members) object.groupId = group.id;
      return;
    }
    case 'SET_GROUP_STATE': {
      const group = findById(scene.groups, requireId(operation.groupId, 'group id'), 'group');
      assertGroupUnlocked(scene, group.parentId, 'change child group state');
      const patch = operation.patch;
      if (group.locked && Object.keys(patch || {}).some(key => key !== 'locked')) {
        throw new SceneTransactionError(`Cannot edit group ${group.id}: group is locked`, 'SCENE_NODE_LOCKED');
      }
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new SceneTransactionError('Invalid group state patch');
      const allowed = new Set(['name', 'visible', 'locked']);
      for (const key of Object.keys(patch)) if (!allowed.has(key)) throw new SceneTransactionError(`Unsupported group property: ${key}`);
      if ('name' in patch) {
        if (typeof patch.name !== 'string' || !patch.name.trim() || patch.name.length > 60) throw new SceneTransactionError('Invalid group name');
        group.name = patch.name.trim();
      }
      if ('visible' in patch) {
        if (typeof patch.visible !== 'boolean') throw new SceneTransactionError('Group visibility must be boolean');
        group.visible = patch.visible;
      }
      if ('locked' in patch) {
        if (typeof patch.locked !== 'boolean') throw new SceneTransactionError('Group lock must be boolean');
        group.locked = patch.locked;
      }
      return;
    }
    case 'REORDER_OBJECT': {
      const object = findById(scene.objects, requireId(operation.objectId, 'object id'), 'object');
      assertGroupUnlocked(scene, object.groupId, 'reorder object');
      if (!Number.isInteger(operation.order) || operation.order < 0 || operation.order > 10000) throw new SceneTransactionError('Invalid object layer order');
      object.order = operation.order;
      return;
    }
    case 'REORDER_OBJECTS': {
      if (!Array.isArray(operation.objectIds) || operation.objectIds.length !== scene.objects.length || operation.objectIds.length > 500) throw new SceneTransactionError('Object ordering must include every scene object exactly once');
      const ids = [...new Set(operation.objectIds.map(id => requireId(id, 'object id')))];
      if (ids.length !== scene.objects.length) throw new SceneTransactionError('Object ordering contains duplicate IDs');
      const ordered = ids.map(id => findById(scene.objects, id, 'object'));
      ordered.forEach((object, index) => { assertGroupUnlocked(scene, object.groupId, 'reorder object'); object.order = index; });
      scene.objects = ordered;
      return;
    }
    case 'REORDER_GROUP': {
      const group = findById(scene.groups, requireId(operation.groupId, 'group id'), 'group');
      assertGroupUnlocked(scene, group.id, 'reorder group');
      if (!Number.isInteger(operation.order) || operation.order < 0 || operation.order > 10000) throw new SceneTransactionError('Invalid group order');
      group.order = operation.order;
      return;
    }
    case 'DELETE_OBJECT': {
      const id = requireId(operation.objectId, 'object id');
      const object = findById(scene.objects, id, 'object');
      assertGroupUnlocked(scene, object.groupId, 'delete object');
      const index = scene.objects.findIndex(item => item.id === id);
      if (index < 0) throw new SceneTransactionError(`Unknown object: ${id}`, 'SCENE_REFERENCE_NOT_FOUND');
      scene.objects.splice(index, 1);
      return;
    }
    case 'DELETE_GROUP': {
      const group = findById(scene.groups, requireId(operation.groupId, 'group id'), 'group');
      assertGroupUnlocked(scene, group.id, 'delete group');
      const hasChildGroups = scene.groups.some(item => item.parentId === group.id);
      const hasObjects = scene.objects.some(item => item.groupId === group.id);
      if (hasChildGroups || hasObjects) {
        throw new SceneTransactionError('Cannot delete a non-empty group; use UNGROUP to preserve its children', 'SCENE_GROUP_NOT_EMPTY');
      }
      scene.groups.splice(scene.groups.indexOf(group), 1);
      return;
    }
    case 'UNGROUP': {
      const group = findById(scene.groups, requireId(operation.groupId, 'group id'), 'group');
      assertGroupUnlocked(scene, group.id, 'ungroup');
      // Explicitly remove the container and promote its direct children without deleting them.
      for (const child of scene.groups) if (child.parentId === group.id) child.parentId = group.parentId;
      for (const object of scene.objects) if (object.groupId === group.id) object.groupId = group.parentId;
      scene.groups.splice(scene.groups.indexOf(group), 1);
      return;
    }
    default:
      throw new SceneTransactionError(`Unsupported scene operation: ${operation.type}`);
  }
}

export function replaySceneOperations(scene, operations) {
  if (!Array.isArray(operations) || operations.length < 1 || operations.length > MAX_OPERATIONS) {
    throw new SceneTransactionError('Replay operation count is invalid', 'SCENE_REPLAY_INVALID');
  }
  const draft = normalizeHierarchy(clone(scene));
  for (const operation of operations) applyOperation(draft, operation);
  validateHierarchy(draft);
  return draft;
}
export class SceneTransactionEngine {
  #scene;
  #revision;
  #undo = [];
  #redo = [];
  #journal = [];
  #idempotency = new Map();
  #listeners = new Set();

  constructor(scene, { revision = 0, historyLimit = MAX_HISTORY } = {}) {
    if (!Number.isSafeInteger(revision) || revision < 0) throw new TypeError('Invalid scene revision');
    if (!Number.isInteger(historyLimit) || historyLimit < 1 || historyLimit > MAX_HISTORY) throw new RangeError('Invalid history limit');
    this.#scene = normalizeHierarchy(clone(scene));
    validateHierarchy(this.#scene);
    this.#revision = revision;
    this.historyLimit = historyLimit;
  }

  get revision() { return this.#revision; }
  get canUndo() { return this.#undo.length > 0; }
  get canRedo() { return this.#redo.length > 0; }

  getSnapshot() {
    return { revision: this.#revision, scene: clone(this.#scene) };
  }

  getJournal() {
    return clone(this.#journal);
  }

  acknowledgeJournal() {
    this.#journal.length = 0;
  }

  subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function');
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  execute(transaction) {
    if (!transaction || typeof transaction !== 'object') throw new SceneTransactionError('Invalid transaction');
    const transactionId = requireId(transaction.id, 'transaction id');
    if (!Array.isArray(transaction.operations) || transaction.operations.length < 1 || transaction.operations.length > MAX_OPERATIONS) {
      throw new SceneTransactionError('Transaction operation count is invalid');
    }
    const fingerprint = JSON.stringify(transaction.operations);
    const prior = this.#idempotency.get(transactionId);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new SceneTransactionError('Transaction id was reused with different operations', 'SCENE_IDEMPOTENCY_CONFLICT');
      return { ...clone(prior.result), duplicate: true };
    }
    const expectedRevision = transaction.expectedRevision ?? this.#revision;
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new SceneTransactionError('Invalid expected revision');
    if (expectedRevision !== this.#revision) {
      throw new SceneTransactionError(`Revision conflict: expected ${expectedRevision}, current ${this.#revision}`, 'SCENE_REVISION_CONFLICT');
    }

    const before = clone(this.#scene);
    const draft = clone(this.#scene);
    for (const operation of transaction.operations) applyOperation(draft, operation);
    validateHierarchy(draft);

    this.#undo.push(before);
    if (this.#undo.length > this.historyLimit) this.#undo.shift();
    this.#redo.length = 0;
    this.#scene = draft;
    this.#revision += 1;
    const entry = {
      kind: 'TRANSACTION',
      revision: this.#revision,
      transactionId,
      operationCount: transaction.operations.length,
      operationTypes: transaction.operations.map(operation => operation.type),
      operations: clone(transaction.operations),
      timestamp: new Date().toISOString(),
    };
    this.#appendJournal(entry);
    const result = { committed: true, duplicate: false, revision: this.#revision, transactionId, scene: clone(this.#scene) };
    this.#rememberIdempotency(transactionId, fingerprint, result);
    this.#publish({ type: 'commit', ...clone(entry), scene: clone(this.#scene) });
    return result;
  }

  undo() {
    if (!this.#undo.length) return { changed: false, revision: this.#revision, scene: clone(this.#scene) };
    this.#redo.push(clone(this.#scene));
    this.#scene = this.#undo.pop();
    validateHierarchy(this.#scene);
    this.#revision += 1;
    const entry = { revision: this.#revision, transactionId: null, operationCount: 0, operationTypes: [], kind: 'UNDO', action: 'undo', snapshot: clone(this.#scene), timestamp: new Date().toISOString() };
    this.#appendJournal(entry);
    this.#publish({ type: 'undo', ...clone(entry), scene: clone(this.#scene) });
    return { changed: true, revision: this.#revision, scene: clone(this.#scene) };
  }

  redo() {
    if (!this.#redo.length) return { changed: false, revision: this.#revision, scene: clone(this.#scene) };
    this.#undo.push(clone(this.#scene));
    if (this.#undo.length > this.historyLimit) this.#undo.shift();
    this.#scene = this.#redo.pop();
    validateHierarchy(this.#scene);
    this.#revision += 1;
    const entry = { revision: this.#revision, transactionId: null, operationCount: 0, operationTypes: [], kind: 'REDO', action: 'redo', snapshot: clone(this.#scene), timestamp: new Date().toISOString() };
    this.#appendJournal(entry);
    this.#publish({ type: 'redo', ...clone(entry), scene: clone(this.#scene) });
    return { changed: true, revision: this.#revision, scene: clone(this.#scene) };
  }

  #appendJournal(entry) {
    this.#journal.push(entry);
    if (this.#journal.length > MAX_JOURNAL) this.#journal.shift();
  }

  #rememberIdempotency(id, fingerprint, result) {
    this.#idempotency.set(id, { fingerprint, result: clone(result) });
    if (this.#idempotency.size > MAX_IDEMPOTENCY_KEYS) this.#idempotency.delete(this.#idempotency.keys().next().value);
  }

  #publish(event) {
    for (const listener of this.#listeners) {
      try { listener(clone(event)); } catch { /* Observers cannot invalidate an already committed transaction. */ }
    }
  }
}
