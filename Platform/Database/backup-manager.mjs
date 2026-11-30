import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, rename, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync, backup as sqliteBackup } from 'node:sqlite';
import { DatabaseConnection } from './connection.mjs';

async function sha256(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}
function inspectDatabase(filePath) {
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').all().map(row => Object.values(row)[0]);
    if (integrity.length !== 1 || integrity[0] !== 'ok') throw new Error('Database integrity check failed');
    const foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all();
    if (foreignKeyViolations.length) throw new Error('Database foreign key check failed');
    const schemaVersion = db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get().version;
    return { schemaVersion };
  } finally { db.close(); }
}

export class DatabaseBackupManager {
  constructor({ databasePath, backupDirectory }) {
    this.databasePath = path.resolve(databasePath);
    this.backupDirectory = path.resolve(backupDirectory || path.join(path.dirname(this.databasePath), 'backups'));
  }

  async createBackup(database) {
    await mkdir(this.backupDirectory, { recursive: true });
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`;
    const backupPath = path.join(this.backupDirectory, `${id}.sqlite`);
    const manifestPath = `${backupPath}.manifest.json`;
    try {
      await sqliteBackup(database.db, backupPath);
      const inspection = inspectDatabase(backupPath);
      const info = await stat(backupPath);
      const manifest = {
        format: 'AstraGameStudio.SQLiteBackup', version: 1, createdAt: new Date().toISOString(),
        fileName: path.basename(backupPath), sizeBytes: info.size, sha256: await sha256(backupPath),
        schemaVersion: inspection.schemaVersion,
      };
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
      return { backupPath, manifestPath, manifest };
    } catch (error) {
      await rm(backupPath, { force: true }).catch(() => {});
      await rm(manifestPath, { force: true }).catch(() => {});
      throw error;
    }
  }

  async validateBackup(backupPath) {
    const resolved = path.resolve(backupPath);
    const manifestPath = `${resolved}.manifest.json`;
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (manifest.format !== 'AstraGameStudio.SQLiteBackup' || manifest.version !== 1) throw new Error('Unsupported backup manifest');
    if (manifest.fileName !== path.basename(resolved)) throw new Error('Backup manifest filename mismatch');
    const info = await stat(resolved);
    if (info.size !== manifest.sizeBytes) throw new Error('Backup size does not match manifest');
    if (await sha256(resolved) !== manifest.sha256) throw new Error('Backup checksum mismatch');
    const inspection = inspectDatabase(resolved);
    if (inspection.schemaVersion !== manifest.schemaVersion) throw new Error('Backup schema version mismatch');
    return { backupPath: resolved, manifest, inspection };
  }

  async restoreBackup({ backupPath, currentConnection }) {
    const validated = await this.validateBackup(backupPath);
    await mkdir(path.dirname(this.databasePath), { recursive: true });
    const token = randomUUID();
    const stagingPath = `${this.databasePath}.${token}.restore-staging`;
    const safetyPath = `${this.databasePath}.pre-restore-${token}.sqlite`;
    const previousPath = `${this.databasePath}.${token}.previous`;
    let closed = false;
    let movedPrevious = false;
    let restoredConnection = null;
    try {
      const source = new DatabaseSync(validated.backupPath, { readOnly: true });
      try { await sqliteBackup(source, stagingPath); } finally { source.close(); }
      inspectDatabase(stagingPath);
      await sqliteBackup(currentConnection.db, safetyPath);
      inspectDatabase(safetyPath);
      const safetyInfo = await stat(safetyPath);
      const safetyManifest = { format: 'AstraGameStudio.PreRestoreSafetyBackup', version: 1, createdAt: new Date().toISOString(), fileName: path.basename(safetyPath), sizeBytes: safetyInfo.size, sha256: await sha256(safetyPath) };
      await writeFile(safetyPath + '.manifest.json', JSON.stringify(safetyManifest, null, 2) + '\n', { flag: 'wx' });
      currentConnection.close();
      closed = true;
      await rename(this.databasePath, previousPath);
      movedPrevious = true;
      await rename(stagingPath, this.databasePath);
      restoredConnection = new DatabaseConnection(this.databasePath);
      await restoredConnection.migrate();
      const finalCheck = restoredConnection.db.prepare('PRAGMA integrity_check').all();
      if (finalCheck.length !== 1 || Object.values(finalCheck[0])[0] !== 'ok') throw new Error('Restored database failed final integrity check');
      await rm(previousPath, { force: true });
      return { connection: restoredConnection, safetyBackupPath: safetyPath, safetyManifestPath: `${safetyPath}.manifest.json`, restoredFrom: validated.backupPath };
    } catch (error) {
      restoredConnection?.close();
      if (movedPrevious) {
        await rm(this.databasePath, { force: true }).catch(() => {});
        await rename(previousPath, this.databasePath).catch(() => {});
      }
      if (closed) {
        const recovery = new DatabaseConnection(this.databasePath);
        await recovery.migrate();
        error.recoveredConnection = recovery;
      }
      throw error;
    } finally {
      await rm(stagingPath, { force: true }).catch(() => {});
    }
  }
}
