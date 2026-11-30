import { createHash, randomUUID } from 'node:crypto';

const stamp = () => new Date().toISOString();

export class SceneRevisionConflictError extends Error {
  constructor(message, { expectedRevision, currentRevision } = {}) {
    super(message);
    this.name = 'SceneRevisionConflictError';
    this.code = 'SCENE_REVISION_CONFLICT';
    this.expectedRevision = expectedRevision;
    this.currentRevision = currentRevision;
    this.status = 409;
  }
}

export class SceneIdempotencyConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SceneIdempotencyConflictError';
    this.code = 'SCENE_IDEMPOTENCY_CONFLICT';
    this.status = 409;
  }
}

function hashPayload(name, scene) {
  return createHash('sha256').update(JSON.stringify({ name, scene })).digest('hex');
}

export class SceneRepository {
  constructor(db) { this.db = db; }

  list(projectId) {
    return this.db.prepare('SELECT id,project_id,name,revision,created_at,updated_at FROM scenes WHERE project_id=? ORDER BY updated_at DESC').all(projectId);
  }

  get(projectId, id) {
    const row = this.db.prepare('SELECT * FROM scenes WHERE project_id=? AND id=?').get(projectId, id);
    return row ? { ...row, scene: JSON.parse(row.scene_json) } : null;
  }

  history(projectId, id, limit = 100) {
    if (!this.get(projectId, id)) return null;
    return this.db.prepare(
      'SELECT revision,transaction_id,operation_type,payload_hash,created_at FROM scene_transactions WHERE scene_id=? ORDER BY revision DESC LIMIT ?'
    ).all(id, limit);
  }

  save({ projectId, id = null, name, scene, expectedRevision, transactionId = randomUUID() }) {
    if (typeof transactionId !== 'string' || !transactionId.trim() || transactionId.length > 100) {
      throw Object.assign(new Error('Invalid transactionId'), { status: 400 });
    }
    const now = stamp();
    const payloadHash = hashPayload(name, scene);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (id) {
        const existing = this.db.prepare('SELECT id,revision FROM scenes WHERE project_id=? AND id=?').get(projectId, id);
        if (!existing) { this.db.exec('ROLLBACK'); return null; }

        const prior = this.db.prepare(
          'SELECT revision,payload_hash FROM scene_transactions WHERE scene_id=? AND transaction_id=?'
        ).get(id, transactionId);
        if (prior) {
          if (prior.payload_hash !== payloadHash) throw new SceneIdempotencyConflictError('Transaction ID was reused with a different scene payload');
          const duplicate = this.get(projectId, id);
          this.db.exec('COMMIT');
          return { ...duplicate, duplicate: true, transactionRevision: prior.revision };
        }

        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
          throw Object.assign(new Error('expectedRevision must be a positive integer'), { status: 400 });
        }
        if (existing.revision !== expectedRevision) {
          throw new SceneRevisionConflictError(
            `Scene revision conflict: expected ${expectedRevision}, current ${existing.revision}`,
            { expectedRevision, currentRevision: existing.revision }
          );
        }
        const nextRevision = existing.revision + 1;
        const update = this.db.prepare(
          'UPDATE scenes SET name=?,scene_json=?,revision=?,updated_at=? WHERE project_id=? AND id=? AND revision=?'
        ).run(name, JSON.stringify(scene), nextRevision, now, projectId, id, expectedRevision);
        if (Number(update.changes) !== 1) {
          const current = this.db.prepare('SELECT revision FROM scenes WHERE project_id=? AND id=?').get(projectId, id);
          throw new SceneRevisionConflictError('Scene was modified by another editor', {
            expectedRevision, currentRevision: current?.revision ?? null
          });
        }
        this.db.prepare(
          'INSERT INTO scene_transactions(id,scene_id,revision,transaction_id,operation_type,payload_hash,created_at) VALUES(?,?,?,?,?,?,?)'
        ).run(randomUUID(), id, nextRevision, transactionId, 'SCENE_SNAPSHOT_SAVE', payloadHash, now);
        const saved = this.get(projectId, id);
        this.db.exec('COMMIT');
        return saved;
      }

      const sceneId = randomUUID();
      const initialRevision = 1;
      this.db.prepare(
        'INSERT INTO scenes(id,project_id,name,scene_json,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
      ).run(sceneId, projectId, name, JSON.stringify(scene), initialRevision, now, now);
      this.db.prepare(
        'INSERT INTO scene_transactions(id,scene_id,revision,transaction_id,operation_type,payload_hash,created_at) VALUES(?,?,?,?,?,?,?)'
      ).run(randomUUID(), sceneId, initialRevision, transactionId, 'SCENE_CREATE', payloadHash, now);
      const saved = this.get(projectId, sceneId);
      this.db.exec('COMMIT');
      return saved;
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }
}
