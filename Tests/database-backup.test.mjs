import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseConnection } from '../Platform/Database/connection.mjs';
import { DatabaseBackupManager } from '../Platform/Database/backup-manager.mjs';
import { ProjectRepository } from '../Platform/Database/repositories/project-repository.mjs';

async function createDb(file) {
  const connection = new DatabaseConnection(file);
  await connection.migrate();
  return connection;
}

test('creates a consistent SQLite backup with schema metadata and SHA-256 checksum', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-backup-'));
  const dbPath = path.join(root, 'live.sqlite');
  const connection = await createDb(dbPath);
  try {
    new ProjectRepository(connection.db).create({ name: 'Backup Source', directory: path.join(root, 'source') });
    const manager = new DatabaseBackupManager({ databasePath: dbPath });
    const result = await manager.createBackup(connection);
    assert.equal(result.manifest.format, 'AstraGameStudio.SQLiteBackup');
    assert.equal(result.manifest.schemaVersion, 10);
    assert.ok(result.manifest.sha256.length === 64);
    const validated = await manager.validateBackup(result.backupPath);
    assert.equal(validated.inspection.schemaVersion, 10);
  } finally { connection.close(); await rm(root, { recursive: true, force: true }); }
});

test('rejects a backup whose database bytes no longer match its checksum', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-backup-corrupt-'));
  const dbPath = path.join(root, 'live.sqlite');
  const connection = await createDb(dbPath);
  try {
    const manager = new DatabaseBackupManager({ databasePath: dbPath });
    const result = await manager.createBackup(connection);
    const bytes = await readFile(result.backupPath);
    bytes[Math.floor(bytes.length / 2)] ^= 0xff;
    await writeFile(result.backupPath, bytes);
    await assert.rejects(manager.validateBackup(result.backupPath), /checksum mismatch/);
  } finally { connection.close(); await rm(root, { recursive: true, force: true }); }
});

test('rejects a tampered manifest checksum before restore touches the live database', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-backup-manifest-'));
  const dbPath = path.join(root, 'live.sqlite');
  const connection = await createDb(dbPath);
  try {
    const manager = new DatabaseBackupManager({ databasePath: dbPath });
    const result = await manager.createBackup(connection);
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf8'));
    manifest.sha256 = '0'.repeat(64);
    await writeFile(result.manifestPath, JSON.stringify(manifest));
    await assert.rejects(manager.restoreBackup({ backupPath: result.backupPath, currentConnection: connection }), /checksum mismatch/);
    assert.equal(connection.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally { connection.close(); await rm(root, { recursive: true, force: true }); }
});

test('restores a validated backup atomically and retains a pre-restore safety backup', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-backup-restore-'));
  const dbPath = path.join(root, 'live.sqlite');
  let connection = await createDb(dbPath);
  const manager = new DatabaseBackupManager({ databasePath: dbPath });
  try {
    const projects = new ProjectRepository(connection.db);
    projects.create({ name: 'Original Project', directory: path.join(root, 'original') });
    const backup = await manager.createBackup(connection);
    projects.create({ name: 'Later Project', directory: path.join(root, 'later') });
    const restored = await manager.restoreBackup({ backupPath: backup.backupPath, currentConnection: connection });
    connection = restored.connection;
    const names = connection.db.prepare('SELECT name FROM projects ORDER BY name').all().map(row => row.name);
    assert.deepEqual(names, ['Original Project']);
    assert.ok((await readFile(restored.safetyBackupPath)).length > 0);
    assert.equal(connection.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally { connection.close(); await rm(root, { recursive: true, force: true }); }
});


test('rejects a structurally corrupt SQLite file even when its manifest checksum is recomputed', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-backup-invalid-db-'));
  const dbPath = path.join(root, 'live.sqlite');
  const connection = await createDb(dbPath);
  try {
    const manager = new DatabaseBackupManager({ databasePath: dbPath });
    const result = await manager.createBackup(connection);
    await writeFile(result.backupPath, Buffer.from('not a sqlite database'));
    const { createHash } = await import('node:crypto');
    const bytes = await readFile(result.backupPath);
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf8'));
    manifest.sizeBytes = bytes.length;
    manifest.sha256 = createHash('sha256').update(bytes).digest('hex');
    await writeFile(result.manifestPath, JSON.stringify(manifest));
    await assert.rejects(manager.restoreBackup({ backupPath: result.backupPath, currentConnection: connection }));
    assert.equal(connection.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(connection.db.prepare('SELECT COUNT(*) AS count FROM projects').get().count, 0);
  } finally { connection.close(); await rm(root, { recursive: true, force: true }); }
});
