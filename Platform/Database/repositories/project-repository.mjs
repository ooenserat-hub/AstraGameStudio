import { randomUUID } from 'node:crypto';

export class ProjectRepository {
  constructor(database) { this.db = database; }

  list() {
    return this.db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all();
  }

  getById(id) {
    return this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) ?? null;
  }

  create({ name, directory, engineVersion = null }) {
    const now = new Date().toISOString();
    const project = { id: randomUUID(), name, directory, engine_id: 'unreal-engine',
      engine_version: engineVersion, status: 'created', created_at: now, updated_at: now };
    this.db.prepare(`INSERT INTO projects
      (id,name,directory,engine_id,engine_version,status,created_at,updated_at)
      VALUES (@id,@name,@directory,@engine_id,@engine_version,@status,@created_at,@updated_at)`).run(project);
    return project;
  }

  updateStatus(id, status) {
    const result = this.db.prepare('UPDATE projects SET status=?,updated_at=? WHERE id=?')
      .run(status, new Date().toISOString(), id);
    return result.changes === 1 ? this.getById(id) : null;
  }
}
