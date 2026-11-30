import { randomUUID } from 'node:crypto';

const stamp = () => new Date().toISOString();

export class SceneRepository {
  constructor(db) { this.db = db; }
  list(projectId) {
    return this.db.prepare('SELECT id,project_id,name,created_at,updated_at FROM scenes WHERE project_id=? ORDER BY updated_at DESC').all(projectId);
  }
  get(projectId, id) {
    const row = this.db.prepare('SELECT * FROM scenes WHERE project_id=? AND id=?').get(projectId, id);
    return row ? { ...row, scene: JSON.parse(row.scene_json) } : null;
  }
  save({ projectId, id = null, name, scene }) {
    const now = stamp();
    if (id) {
      const existing = this.get(projectId, id);
      if (!existing) return null;
      this.db.prepare('UPDATE scenes SET name=?,scene_json=?,updated_at=? WHERE project_id=? AND id=?')
        .run(name, JSON.stringify(scene), now, projectId, id);
      return this.get(projectId, id);
    }
    const sceneId = randomUUID();
    this.db.prepare('INSERT INTO scenes(id,project_id,name,scene_json,created_at,updated_at) VALUES(?,?,?,?,?,?)')
      .run(sceneId, projectId, name, JSON.stringify(scene), now, now);
    return this.get(projectId, sceneId);
  }
}
