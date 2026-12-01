import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseConnection } from '../Platform/Database/connection.mjs';
import { ProjectRepository } from '../Platform/Database/repositories/project-repository.mjs';
import { AssetRepository, AssetPipelineJournalRepository } from '../Platform/Database/repositories/domain-repositories.mjs';

function record(relativePath, bytes) {
  return {
    relativePath, assetType: 'model',
    metadata: {
      sizeBytes: bytes.length,
      integrity: {
        algorithm: 'sha256',
        digest: bytes.toString('hex').padEnd(64, '0').slice(0, 64),
        verifiedDuringRead: true,
      },
    },
  };
}

test('asset versions and all lineage edges commit atomically or roll back together', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-atomic-asset-lineage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const project = new ProjectRepository(database.db).create({ name: 'Atomic Assets', directory: path.join(root, 'project') });
    const assets = new AssetRepository(database.db);
    const records = [
      record('Assets/source.blend', Buffer.from('source')),
      record('Assets/derived.glb', Buffer.from('derived')),
    ];
    assert.throws(() => assets.recordTransformationAtomic({
      projectId: project.id,
      records,
      lineageEdges: [{
        sourcePath: 'Assets/source.blend', derivedPath: 'Assets/derived.glb',
        transformation: 'test-transform', toolId: 'INVALID_UPPERCASE',
        metadata: { qualityGate: 'PASSED' },
      }],
    }), error => error.code === 'ASSET_LINEAGE_INPUT_INVALID');
    assert.equal(assets.list(project.id).length, 0);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM asset_versions').get().count, 0);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM asset_lineage').get().count, 0);

    const committed = assets.recordTransformationAtomic({
      projectId: project.id,
      records,
      lineageEdges: [{
        sourcePath: 'Assets/source.blend', derivedPath: 'Assets/derived.glb',
        transformation: 'test-transform', toolId: 'blender',
        metadata: { qualityGate: 'PASSED' },
      }],
    });
    assert.equal(committed.assetSync.versionsCreated, 2);
    assert.equal(committed.lineage.length, 1);
    assert.equal(assets.list(project.id).length, 2);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM asset_versions').get().count, 2);
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM asset_lineage').get().count, 1);
  } finally {
    database.close();
  }
});

test('pipeline journal persists stage state, output hashes, retries and interrupted recovery', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-pipeline-journal-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const project = new ProjectRepository(database.db).create({ name: 'Journal Project', directory: path.join(root, 'project') });
    const journal = new AssetPipelineJournalRepository(database.db);
    const stages = [
      { id: 'export', type: 'blender-export-glb', inputPath: 'Assets/a.blend', outputPath: 'Assets/a.glb', dependsOn: [] },
      { id: 'import', type: 'godot-import', dependsOn: ['export'] },
    ];
    const created = journal.createOrGetRun({ runId: 'run-journal-1', projectId: project.id, stages });
    assert.equal(created.status, 'planned');
    assert.deepEqual(created.stages.map(stage => stage.status), ['pending', 'pending']);
    assert.throws(() => journal.createOrGetRun({
      runId: 'run-journal-1', projectId: project.id,
      stages: [{ ...stages[0], outputPath: 'Assets/changed.glb' }, stages[1]],
    }), error => error.code === 'PIPELINE_RUN_CONFLICT');

    journal.claimRun('run-journal-1');
    assert.throws(() => journal.claimRun('run-journal-1'), error => error.code === 'PIPELINE_RUN_ACTIVE');
    journal.markStageRunning('run-journal-1', 'export');
    journal.markStagePassed('run-journal-1', 'export', {
      result: { passed: true },
      outputManifest: [{ relativePath: 'Assets/a.glb', sha256: 'a'.repeat(64), sizeBytes: 123 }],
    });
    journal.markStageRunning('run-journal-1', 'import');
    const interrupted = journal.markAbandonedRunsInterrupted(project.id);
    assert.equal(interrupted, 1);
    const recovered = journal.getRun('run-journal-1');
    assert.equal(recovered.status, 'blocked');
    assert.equal(recovered.stages[0].status, 'passed');
    assert.equal(recovered.stages[0].outputManifest[0].sha256, 'a'.repeat(64));
    assert.equal(recovered.stages[1].status, 'interrupted');
    assert.equal(recovered.stages[1].error.code, 'PIPELINE_PROCESS_INTERRUPTED');
  } finally {
    database.close();
  }
});
