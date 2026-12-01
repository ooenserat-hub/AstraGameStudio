import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('asset registration persists verified SHA-256 identity and remains unchanged on repeat scan', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-pipeline-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
  });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  try {
    const created = await fetch(base + '/api/v1/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Asset Identity Fixture' }),
    });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    const assetBytes = Buffer.from('stable-content-addressed-asset\n');
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'sprite.png'), assetBytes);

    const register = () => fetch(base + '/api/v1/discovery/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: project.id }),
    });

    const first = await register();
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    assert.equal(firstBody.qualityGate.passed, true);
    const firstAssets = (await (await fetch(base + '/api/v1/assets?projectId=' + project.id)).json()).items;
    const stored = firstAssets.find(item => item.relative_path === 'Assets/sprite.png');
    assert.ok(stored);
    assert.deepEqual(stored.metadata.integrity, {
      algorithm: 'sha256',
      digest: createHash('sha256').update(assetBytes).digest('hex'),
      verifiedDuringRead: true,
    });

    const second = await register();
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.ok(secondBody.unchanged >= 1);
    assert.equal(secondBody.updated, 0);
    const finalAssets = (await (await fetch(base + '/api/v1/assets?projectId=' + project.id)).json()).items;
    assert.equal(finalAssets.find(item => item.relative_path === 'Assets/sprite.png').metadata.integrity.digest,
      stored.metadata.integrity.digest);

    const changedBytes = Buffer.from('updated content after import\n');
    await writeFile(path.join(project.directory, 'Assets', 'sprite.png'), changedBytes);
    const third = await register();
    assert.equal(third.status, 200);
    const thirdBody = await third.json();
    assert.ok(thirdBody.updated >= 1);
    const changedAssets = (await (await fetch(base + '/api/v1/assets?projectId=' + project.id)).json()).items;
    const changedRecord = changedAssets.find(item => item.relative_path === 'Assets/sprite.png');
    assert.equal(changedRecord.metadata.integrity.digest, createHash('sha256').update(changedBytes).digest('hex'));
    assert.notEqual(changedRecord.metadata.integrity.digest, stored.metadata.integrity.digest);
  } finally {
    await app.close();
  }
});


test('asset lineage API binds verified versions and rejects client-forged integrity metadata', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-lineage-api-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
  });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  try {
    const created = await fetch(base + '/api/v1/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Lineage API Fixture' }),
    });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'source.png'), Buffer.from('source-image'));
    await writeFile(path.join(project.directory, 'Assets', 'derived.png'), Buffer.from('derived-image'));

    const registered = await fetch(base + '/api/v1/discovery/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: project.id }),
    });
    assert.equal(registered.status, 200);

    const versionsResponse = await fetch(base + '/api/v1/assets/versions?projectId=' + project.id + '&relativePath=Assets%2Fsource.png');
    assert.equal(versionsResponse.status, 200);
    const versions = (await versionsResponse.json()).items;
    assert.equal(versions.length, 1);
    assert.match(versions[0].content_sha256, /^[a-f0-9]{64}$/);

    const body = {
      projectId: project.id,
      sourcePath: 'Assets/source.png',
      derivedPath: 'Assets/derived.png',
      transformation: 'fixture-conversion',
      toolId: 'fixture-tool',
      toolVersion: '1.0.0',
      metadata: { qualityGate: 'PASSED' },
    };
    const createLineage = () => fetch(base + '/api/v1/assets/lineage', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const first = await createLineage();
    assert.equal(first.status, 201);
    const lineage = (await first.json()).lineage;
    assert.equal(lineage.source_path, body.sourcePath);
    assert.equal(lineage.derived_path, body.derivedPath);
    assert.equal(lineage.tool_version, '1.0.0');

    const duplicate = await createLineage();
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).lineage.created, false);

    const listed = await fetch(base + '/api/v1/assets/lineage?projectId=' + project.id);
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).items.length, 1);

    const forged = await fetch(base + '/api/v1/assets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        projectId: project.id,
        relativePath: 'Assets/forged.png',
        assetType: 'texture',
        metadata: { integrity: { algorithm: 'sha256', digest: 'a'.repeat(64), verifiedDuringRead: true }, sizeBytes: 1 },
      }),
    });
    assert.equal(forged.status, 400);
    assert.equal((await forged.json()).error, 'ASSET_INTEGRITY_SERVER_MANAGED');
  } finally {
    await app.close();
  }
});
