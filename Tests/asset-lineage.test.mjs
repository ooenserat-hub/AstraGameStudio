import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseConnection } from '../Platform/Database/connection.mjs';
import { ProjectRepository } from '../Platform/Database/repositories/project-repository.mjs';
import { AssetRepository } from '../Platform/Database/repositories/domain-repositories.mjs';

function assetRecord(relativePath, bytes, category = 'model') {
  const digest = bytes.toString('hex').padEnd(64, '0').slice(0, 64);
  return {
    relativePath,
    assetType: category,
    metadata: {
      sizeBytes: bytes.length,
      integrity: { algorithm: 'sha256', digest, verifiedDuringRead: true }
    }
  };
}

test('asset versions record content transitions and preserve A-to-B-to-A history', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-versions-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const project = new ProjectRepository(database.db).create({
      name: 'Versioned Asset Project',
      directory: path.join(root, 'project')
    });
    const assets = new AssetRepository(database.db);
    const a = Buffer.from('a');
    const b = Buffer.from('b');
    assert.equal(assets.upsertDiscovered(project.id, [assetRecord('Assets/source.blend', a)]).versionsCreated, 1);
    assert.equal(assets.upsertDiscovered(project.id, [assetRecord('Assets/source.blend', a)]).versionsCreated, 0);
    assert.equal(assets.upsertDiscovered(project.id, [assetRecord('Assets/source.blend', b)]).versionsCreated, 1);
    assert.equal(assets.upsertDiscovered(project.id, [assetRecord('Assets/source.blend', a)]).versionsCreated, 1);
    const versions = assets.listVersions(project.id, 'Assets/source.blend');
    assert.deepEqual(versions.map(item => item.version_number), [3, 2, 1]);
    assert.deepEqual(versions.map(item => item.content_sha256), [
      assetRecord('x', a).metadata.integrity.digest,
      assetRecord('x', b).metadata.integrity.digest,
      assetRecord('x', a).metadata.integrity.digest
    ]);
  } finally {
    database.close();
  }
});

test('asset lineage binds exact source and derived versions and is idempotent', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-lineage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const projects = new ProjectRepository(database.db);
    const project = projects.create({ name: 'Lineage Project', directory: path.join(root, 'project') });
    const otherProject = projects.create({ name: 'Other Project', directory: path.join(root, 'other-project') });
    const assets = new AssetRepository(database.db);
    const source = assetRecord('Models/character.blend', Buffer.from('source-model'));
    const derived = assetRecord('Models/character.glb', Buffer.from('derived-glb'));
    assets.upsertDiscovered(project.id, [source, derived]);
    const foreignAsset = assets.create({ projectId: otherProject.id, relativePath: 'foreign.bin', assetType: 'binary' });
    assert.throws(() => database.db.prepare('INSERT INTO asset_versions(id,project_id,asset_id,version_number,content_sha256,size_bytes,metadata_json,observed_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('cross-project-version', project.id, foreignAsset.id, 1, 'b'.repeat(64), 1, '{}', new Date().toISOString()), /FOREIGN KEY constraint failed/);

    const input = {
      projectId: project.id,
      sourcePath: source.relativePath,
      derivedPath: derived.relativePath,
      transformation: 'blender-export-glb',
      toolId: 'blender',
      toolVersion: '5.1.2',
      metadata: { exportFormat: 'GLB', qualityGate: 'PASSED', provenance: { z: 1, a: 2 } }
    };
    const first = assets.recordLineage(input);
    assert.equal(first.created, true);
    assert.equal(first.source_path, source.relativePath);
    assert.equal(first.derived_path, derived.relativePath);
    assert.equal(first.source_sha256, source.metadata.integrity.digest);
    assert.equal(first.derived_sha256, derived.metadata.integrity.digest);
    assert.equal(first.tool_version, '5.1.2');
    assert.deepEqual(first.metadata, input.metadata);

    const duplicate = assets.recordLineage({ ...input, metadata: { provenance: { a: 2, z: 1 }, qualityGate: 'PASSED', exportFormat: 'GLB' } });
    assert.equal(duplicate.created, false);
    assert.equal(duplicate.id, first.id);
    assert.equal(assets.listLineage(project.id).length, 1);
    assert.throws(() => assets.recordLineage({
      ...input,
      sourcePath: input.derivedPath,
      derivedPath: input.sourcePath,
      transformation: 'reverse-edge'
    }), error => error.code === 'ASSET_LINEAGE_CYCLE');
    assert.throws(() => assets.recordLineage({ ...input, metadata: { qualityGate: 'FAILED' } }),
      error => error.code === 'ASSET_LINEAGE_METADATA_CONFLICT');
    assert.throws(() => assets.recordLineage({ ...input, toolId: 'Blender' }),
      error => error.code === 'ASSET_LINEAGE_INPUT_INVALID');
    assert.throws(() => assets.recordLineage({ ...input, sourcePath: '../outside.blend' }),
      error => error.code === 'ASSET_LINEAGE_PATH_INVALID');
    assert.throws(() => assets.recordLineage({ ...input, sourcePath: 'Assets/file.png:secret' }),
      error => error.code === 'ASSET_LINEAGE_PATH_INVALID');

    const updatedSource = assetRecord(source.relativePath, Buffer.from('changed-source'));
    assets.upsertDiscovered(project.id, [updatedSource]);
    const lineage = assets.listLineage(project.id)[0];
    assert.equal(lineage.source_sha256, source.metadata.integrity.digest);
    assert.equal(assets.listVersions(project.id, source.relativePath).length, 2);

    assert.throws(() => assets.recordLineage({
      ...input, sourcePath: input.derivedPath, derivedPath: input.derivedPath
    }), /distinct/);
    assert.throws(() => assets.recordLineage({
      ...input, projectId: 'missing-project'
    }), error => error.code === 'ASSET_LINEAGE_VERSION_REQUIRED');
  } finally {
    database.close();
  }
});

test('asset lineage rejects invalid digests before writing version rows', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-version-invalid-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const project = new ProjectRepository(database.db).create({
      name: 'Invalid Version Project',
      directory: path.join(root, 'project')
    });
    const assets = new AssetRepository(database.db);
    assert.throws(() => assets.upsertDiscovered(project.id, [{
      relativePath: 'asset.bin',
      assetType: 'binary',
      metadata: { sizeBytes: 1, integrity: { algorithm: 'sha256', digest: 'not-a-sha' } }
    }]), /invalid/i);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM asset_versions').get().count, 0);
  } finally {
    database.close();
  }
});
