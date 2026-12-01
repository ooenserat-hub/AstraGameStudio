import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('successful Blender, Krita, Material Maker and Godot exports persist verified assets and lineage', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-tool-lineage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const adapters = {
    blenderEngineAdapter: {
      async exportGlb({ projectDirectory, outputPath }) {
        if (outputPath.includes('blocked')) return { passed: false, blocked: true, error: 'BLENDER_NOT_INSTALLED' };
        await mkdir(path.dirname(path.join(projectDirectory, outputPath)), { recursive: true });
        await writeFile(path.join(projectDirectory, outputPath), Buffer.from('glb-export-fixture'));
        return { passed: true, version: '4.5.0', outputSizeBytes: 18, validation: { passed: true } };
      },
    },
    kritaEngineAdapter: {
      async exportImage({ projectDirectory, outputPath }) {
        await mkdir(path.dirname(path.join(projectDirectory, outputPath)), { recursive: true });
        await writeFile(path.join(projectDirectory, outputPath), Buffer.from('PNG-export-fixture'));
        return { passed: true, version: '5.3.4.1', format: 'png', outputSizeBytes: 18 };
      },
    },
    materialMakerEngineAdapter: {
      async exportMaterial({ projectDirectory, outputDirectory }) {
        const files = [
          { relativePath: 'textures/albedo.png', extension: '.png', sizeBytes: 16 },
          { relativePath: 'materials/terrain.tres', extension: '.tres', sizeBytes: 24 },
        ];
        for (const file of files) {
          const absolute = path.join(projectDirectory, outputDirectory, file.relativePath);
          await mkdir(path.dirname(absolute), { recursive: true });
          await writeFile(absolute, Buffer.from('material-export-fixture:' + file.relativePath));
        }
        return { passed: true, version: '1.4.0', files, fileCount: files.length, totalBytes: 40 };
      },
    },
    godotEngineAdapter: {
      async executeProject({ projectDirectory, operation, outputPath }) {
        if (operation === 'export') {
          const absolute = path.join(projectDirectory, outputPath);
          await mkdir(path.dirname(absolute), { recursive: true });
          await writeFile(absolute, Buffer.from('godot-export-fixture'));
        }
        return { passed: true, operation, version: '4.4.1' };
      },
    },
  };
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    ...adapters,
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const call = (route, method = 'GET', body) => fetch(base + route, {
    method, headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    const created = await (await call('/projects', 'POST', { name: 'Tool Lineage Fixture' })).json();
    const project = created.project;
    await writeFile(path.join(project.directory, 'project.godot'), 'config_version=5\n');
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'hero.blend'), 'source blend');
    await writeFile(path.join(project.directory, 'Assets', 'hero.kra'), 'source krita');
    await writeFile(path.join(project.directory, 'Assets', 'terrain.ptex'), 'source ptex');

    const blender = await call(`/projects/${project.id}/blender/export-glb`, 'POST', {
      inputPath: 'Assets/hero.blend', outputPath: 'Assets/hero.glb',
    });
    assert.equal(blender.status, 200);
    assert.equal((await blender.json()).result.assetRegistration.lineage.length, 1);

    const krita = await call(`/projects/${project.id}/krita/export-image`, 'POST', {
      inputPath: 'Assets/hero.kra', outputPath: 'Assets/hero.png',
    });
    assert.equal(krita.status, 200);
    assert.equal((await krita.json()).result.assetRegistration.lineage.length, 1);

    const material = await call(`/projects/${project.id}/material-maker/export-material`, 'POST', {
      inputPath: 'Assets/terrain.ptex', outputDirectory: 'Assets/Materials/Terrain', target: 'Godot',
    });
    assert.equal(material.status, 200);
    assert.equal((await material.json()).result.assetRegistration.lineage.length, 2);

    const godot = await call(`/projects/${project.id}/godot`, 'POST', {
      operation: 'export', preset: 'Desktop', outputPath: 'Build/game.bin',
    });
    assert.equal(godot.status, 200);
    assert.equal((await godot.json()).result.assetRegistration.lineage.length, 1);

    const task = await (await call('/tasks', 'POST', {
      projectId: project.id, title: 'Export GLB through task engine', taskType: 'blender-export-glb',
      input: { inputPath: 'Assets/hero.blend', outputPath: 'Assets/task-hero.glb' },
    })).json();
    const executed = await call(`/tasks/${task.task.id}/execute`, 'POST', {});
    assert.equal(executed.status, 200);
    const taskResult = await executed.json();
    assert.equal(taskResult.status, 'completed');
    assert.equal(taskResult.result.assetRegistration.lineage.length, 1);

    const lineage = await (await call(`/assets/lineage?projectId=${project.id}`)).json();
    assert.equal(lineage.items.length, 6);
    assert.deepEqual(new Set(lineage.items.map(item => item.tool_id)), new Set(['blender', 'krita', 'material-maker', 'godot']));
    for (const item of lineage.items) {
      assert.match(item.source_sha256, /^[a-f0-9]{64}$/);
      assert.match(item.derived_sha256, /^[a-f0-9]{64}$/);
      assert.equal(item.metadata.qualityGate, 'PASSED');
    }
    const assets = await (await call(`/assets?projectId=${project.id}`)).json();
    assert.ok(assets.items.some(item => item.relative_path === 'Assets/Materials/Terrain/materials/terrain.tres'));
    assert.ok(assets.items.every(item => item.metadata.integrity?.verifiedDuringRead === true));
  } finally {
    await app.close();
  }
});

test('failed tool export does not register an output asset or lineage edge', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-tool-lineage-failure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    blenderEngineAdapter: {
      async exportGlb() { return { passed: false, blocked: true, error: 'BLENDER_NOT_INSTALLED', message: 'Runtime missing' }; },
    },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  try {
    const created = await (await fetch(base + '/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked Export Fixture' }),
    })).json();
    const project = created.project;
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'source.blend'), 'source');
    const response = await fetch(base + `/projects/${project.id}/blender/export-glb`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputPath: 'Assets/source.blend', outputPath: 'Assets/blocked.glb' }),
    });
    assert.equal(response.status, 409);
    const assets = await (await fetch(base + `/assets?projectId=${project.id}`)).json();
    assert.equal(assets.items.length, 0);
    const lineage = await (await fetch(base + `/assets/lineage?projectId=${project.id}`)).json();
    assert.equal(lineage.items.length, 0);
  } finally {
    await app.close();
  }
});


test('source mutation during a successful tool run blocks provenance registration', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-tool-lineage-source-race-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'workspace'),
    port: 0,
    blenderEngineAdapter: {
      async exportGlb({ projectDirectory, inputPath, outputPath }) {
        await writeFile(path.join(projectDirectory, inputPath), 'source changed during export');
        const output = path.join(projectDirectory, outputPath);
        await mkdir(path.dirname(output), { recursive: true });
        await writeFile(output, 'generated output');
        return { passed: true, version: '4.5.0' };
      },
    },
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  try {
    const created = await (await fetch(base + '/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Source Race Fixture' }),
    })).json();
    const project = created.project;
    await mkdir(path.join(project.directory, 'Assets'), { recursive: true });
    await writeFile(path.join(project.directory, 'Assets', 'source.blend'), 'original source');
    const response = await fetch(base + `/projects/${project.id}/blender/export-glb`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputPath: 'Assets/source.blend', outputPath: 'Assets/generated.glb' }),
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'ASSET_SOURCE_CHANGED_DURING_TRANSFORM');
    const assets = await (await fetch(base + `/assets?projectId=${project.id}`)).json();
    assert.equal(assets.items.length, 0);
    const lineage = await (await fetch(base + `/assets/lineage?projectId=${project.id}`)).json();
    assert.equal(lineage.items.length, 0);
  } finally {
    await app.close();
  }
});
