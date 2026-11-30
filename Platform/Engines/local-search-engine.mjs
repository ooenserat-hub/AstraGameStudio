function tokenizeQuery(query) {
  return [...query.matchAll(/[\p{L}\p{N}_]+/gu)].map(match => match[0]);
}

export class LocalSearchEngine {
  constructor(db) {
    this.db = db;
    this.insertStatement = db.prepare(
      'INSERT INTO content_search(title, body, kind, source_id) VALUES(?, ?, ?, ?)'
    );
  }

  collectRecords() {
    const rows = [{
      title: 'Starfall',
      body: '2D arcade shooter game web canvas JavaScript Android Windows game',
      kind: 'game',
      source_id: 'starfall',
    }];

    for (const project of this.db.prepare(
      'SELECT id, name, directory, status, engine_version FROM projects'
    ).all()) {
      rows.push({
        title: project.name,
        body: [project.directory, project.status, project.engine_version || ''].join(' '),
        kind: 'project',
        source_id: project.id,
      });
    }

    for (const asset of this.db.prepare(
      'SELECT id, project_id, relative_path, asset_type, metadata_json FROM assets'
    ).all()) {
      rows.push({
        title: asset.relative_path,
        body: [asset.asset_type, asset.metadata_json, asset.project_id || ''].join(' '),
        kind: 'asset',
        source_id: asset.id,
      });
    }

    for (const task of this.db.prepare(
      'SELECT id, project_id, title, task_type, status FROM tasks'
    ).all()) {
      rows.push({
        title: task.title,
        body: [task.task_type, task.status, task.project_id || ''].join(' '),
        kind: 'task',
        source_id: task.id,
      });
    }

    for (const plugin of this.db.prepare(
      'SELECT id, project_id, plugin_key, version, enabled FROM plugins'
    ).all()) {
      rows.push({
        title: plugin.plugin_key,
        body: [plugin.version || '', plugin.enabled ? 'enabled' : 'disabled', plugin.project_id || ''].join(' '),
        kind: 'plugin',
        source_id: plugin.id,
      });
    }

    return rows;
  }

  rebuild() {
    const rows = this.collectRecords();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM content_search');
      for (const row of rows) {
        this.insertStatement.run(row.title, row.body, row.kind, row.source_id);
      }
      this.db.exec('COMMIT');
      return rows.length;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  search(query, limit = 30) {
    const normalized = String(query ?? '').trim().slice(0, 200);
    const boundedLimit = Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 30;
    if (!normalized) {
      return { query: normalized, total: 0, indexed: 0, items: [], engine: 'sqlite-fts5' };
    }

    const tokens = tokenizeQuery(normalized);
    const indexed = this.rebuild();
    if (!tokens.length) {
      return { query: normalized, total: 0, indexed, items: [], engine: 'sqlite-fts5' };
    }

    // Quote every token and bind the expression: user input is never SQL or FTS syntax.
    const expression = tokens.map(token => '"' + token.replace(/"/g, '""') + '"*').join(' AND ');
    const total = this.db.prepare(
      'SELECT count(*) AS count FROM content_search WHERE content_search MATCH ?'
    ).get(expression).count;
    const items = this.db.prepare(`
      SELECT title, body, kind, source_id, bm25(content_search) AS rank
      FROM content_search
      WHERE content_search MATCH ?
      ORDER BY rank, title COLLATE NOCASE
      LIMIT ?
    `).all(expression, boundedLimit).map(row => ({
      title: row.title,
      snippet: row.body.slice(0, 220),
      type: row.kind,
      id: row.source_id,
      score: Number((-row.rank).toFixed(5)),
    }));

    return { query: normalized, total, indexed, engine: 'sqlite-fts5', items };
  }
}
