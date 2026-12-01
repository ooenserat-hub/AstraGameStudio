import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { OpenSourceIntegrationRegistry } from '../Platform/Engines/open-source-integration-registry.mjs';

test('open-source integration registry exposes the six requested tools and their licenses', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-integrations-'));
  try {
    const packageRoot = path.join(root, 'Integrations', 'PlaywrightCore', 'package');
    await mkdir(packageRoot, { recursive: true });
    await writeFile(path.join(packageRoot, 'package.json'), JSON.stringify({ version: '1.65.1' }));
    await writeFile(path.join(packageRoot, 'index.mjs'), 'export {};');
    const integrationsRoot = path.join(root, 'Integrations');
    await mkdir(integrationsRoot, { recursive: true });
    await writeFile(path.join(integrationsRoot, 'open-source-provenance.json'), JSON.stringify({ schemaVersion: 1, components: [
      { id: 'godot', version: '4.7.2', sourceTag: '4.7.2-stable', sourceCommit: 'ed1daf0bf001b61586d9930840f2f1394092c079', sourcePinned: true, vendored: false, integrationMode: 'external-process-adapter', licenseAuditStatus: 'pending', releaseChannel: 'stable' },
      { id: 'krita', version: '5.3.4.1', sourceCommit: null, sourcePinned: false, vendored: false, integrationMode: 'external-process-adapter', licenseAuditStatus: 'source-revision-pending' }
    ] }));
    const registry = new OpenSourceIntegrationRegistry({ repositoryRoot: root, env: {}, probeVersions: false });
    const result = await registry.list();
    assert.deepEqual(result.items.map(item => item.id), ['godot', 'blender', 'krita', 'material-maker', 'tracy', 'playwright']);
    assert.equal(result.summary.total, 6);
    assert.equal(result.summary.ready, 1);
    assert.equal(result.items.find(item => item.id === 'playwright').license, 'Apache-2.0');
    assert.equal(result.items.find(item => item.id === 'godot').license, 'MIT');
    assert.equal(result.items.find(item => item.id === 'blender').license, 'GPL-3.0-or-later');
    assert.equal(result.items.find(item => item.id === 'godot').provenance.sourcePinned, true);
    assert.equal(result.items.find(item => item.id === 'godot').provenance.sourceCommit, 'ed1daf0bf001b61586d9930840f2f1394092c079');
    assert.equal(result.items.find(item => item.id === 'krita').provenance.sourcePinned, false);
    assert.equal(result.items.find(item => item.id === 'krita').provenance.sourceCommit, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('registry detects installed external tools without executing arbitrary shell commands', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-tool-detect-'));
  try {
    const bin = path.join(root, 'bin');
    await mkdir(bin);
    await writeFile(path.join(bin, 'godot.exe'), 'fixture executable');
    await writeFile(path.join(bin, 'blender.exe'), 'fixture executable');
    const registry = new OpenSourceIntegrationRegistry({ repositoryRoot: root, env: { PATH: bin }, probeVersions: false });
    const result = await registry.list();
    assert.equal(result.items.find(item => item.id === 'godot').status, 'ready');
    assert.equal(result.items.find(item => item.id === 'godot').detectionSource, 'PATH');
    assert.equal(result.items.find(item => item.id === 'blender').status, 'ready');
    assert.equal(result.items.find(item => item.id === 'krita').status, 'not-installed');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('registry returns null for unknown integration identifiers', async () => {
  const registry = new OpenSourceIntegrationRegistry({ env: {}, probeVersions: false });
  assert.equal(await registry.get('../godot'), null);
  assert.equal(await registry.get('unknown-tool'), null);
});


test('Godot registry honors an explicit portable executable path without requiring PATH mutation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-godot-override-'));
  try {
    const executable = path.join(root, 'Godot.exe');
    await writeFile(executable, 'portable Godot test fixture');
    const registry = new OpenSourceIntegrationRegistry({ repositoryRoot: root, env: { ASTRA_GODOT_EXECUTABLE: executable, PATH: '' }, probeVersions: false });
    const godot = await registry.get('godot');
    assert.equal(godot.status, 'ready');
    assert.equal(godot.executableFound, true);
    assert.equal(godot.detectionSource, 'environment-override');
    assert.equal((await registry.resolveExecutable('godot')).path, executable);
  } finally { await rm(root, { recursive: true, force: true }); }
});
