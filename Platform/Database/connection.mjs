import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = path.join(HERE, 'migrations');

export class DatabaseConnection {
  constructor(databasePath) {
    this.databasePath = databasePath;
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  }

  async migrate() {
    this.db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL
    )`);
    const files = (await readdir(MIGRATIONS)).filter(name => /^\d+_[a-z0-9_-]+\.sql$/i.test(name)).sort();
    for (const name of files) {
      const version = Number(name.split('_', 1)[0]);
      if (!Number.isSafeInteger(version) || version < 1) throw new Error(`Invalid migration filename: ${name}`);
      const alreadyApplied = this.db.prepare('SELECT 1 FROM schema_migrations WHERE version=?').get(version);
      if (alreadyApplied) continue;
      const sql = await readFile(path.join(MIGRATIONS, name), 'utf8');
      this.db.exec('BEGIN IMMEDIATE');
      try {
        this.db.exec(sql);
        this.db.prepare('INSERT INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)')
          .run(version, name.replace(/^\d+_/, '').replace(/\.sql$/i, ''), new Date().toISOString());
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        error.message = `Migration ${name} failed: ${error.message}`;
        throw error;
      }
    }
    return this.db.prepare('SELECT version,name,applied_at FROM schema_migrations ORDER BY version').all();
  }

  close() { this.db.close(); }
}
