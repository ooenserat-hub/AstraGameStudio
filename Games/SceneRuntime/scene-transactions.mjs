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

  getSnapshot() {
    return { revision: this.#revision, scene: clone(this.#scene) };
  }

  getJournal() {
    return clone(this.#journal);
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
      revision: this.#revision,
      transactionId,
      operationCount: transaction.operations.length,
      operationTypes: transaction.operations.map(operation => operation.type),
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
    const entry = { revision: this.#revision, transactionId: null, operationCount: 0, operationTypes: [], action: 'undo', timestamp: new Date().toISOString() };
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
    const entry = { revision: this.#revision, transactionId: null, operationCount: 0, operationTypes: [], action: 'redo', timestamp: new Date().toISOString() };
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
