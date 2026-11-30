import { randomUUID } from 'node:crypto';

export class DiagnosticsRepository {
  constructor(database) { this.db = database; }

  add({ projectId = null, component, severity = 'info', code, message, details = {} }) {
    const row = { id: randomUUID(), project_id: projectId, component, severity, code, message,
      details_json: JSON.stringify(details), created_at: new Date().toISOString() };
    this.db.prepare(`INSERT INTO diagnostics
      (id,project_id,component,severity,code,message,details_json,created_at)
      VALUES (@id,@project_id,@component,@severity,@code,@message,@details_json,@created_at)`).run(row);
    return { ...row, details };
  }

  list(projectId = null, limit = 100) {
    const rows = projectId
      ? this.db.prepare('SELECT * FROM diagnostics WHERE project_id=? ORDER BY created_at DESC LIMIT ?').all(projectId, limit)
      : this.db.prepare('SELECT * FROM diagnostics ORDER BY created_at DESC LIMIT ?').all(limit);
    return rows.map(row => ({ ...row, details: JSON.parse(row.details_json) }));
  }
}
