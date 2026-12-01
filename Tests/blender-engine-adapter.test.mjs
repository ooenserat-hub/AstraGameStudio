import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readFile, symlink, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BlenderEngineAdapter } from '../Platform/Engines/blender-engine-adapter.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-blender-adapter-'));
  const project = path.join(root, 'workspace', 'Demo');
  await mkdir(project, { recursive: true });
  await writeFile(path.join(project, 'source.blend'), 'fixture blend');
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, workspaceRoot: path.join(root, 'workspace'), project };
}

function registry(installed = true) {
  return {
    async get() { return { id: 'blender', executableFound: installed, version: '4.x' }; },
    async resolveExecutable() { return installed ? { path: 'C:/tools/blender.exe' } : null; },
  };
}

test('Blender adapter blocks clearly when local Blender runtime is missing', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new BlenderEngineAdapter({ workspaceRoot, registry: registry(false) });
  const result = await adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'Export/model.glb' });
  assert.equal(result.blocked, true);
  assert.equal(result.error, 'BLENDER_NOT_INSTALLED');
  await assert.rejects(() => access(path.join(project, 'Export')));
});

test('Blender export uses fixed safe CLI flags and validates the generated GLB', async t => {
  const { workspaceRoot, project } = await fixture(t);
  let invocation;
  let validated;
  let scriptContents;
  const adapter = new BlenderEngineAdapter({
    workspaceRoot,
    registry: registry(),
    inspector: { async validateGltf(root, relativePath) { validated = { root, relativePath }; return { passed: true, issues: [] }; } },
    execute: async (executable, args, options) => {
      invocation = { executable, args, options };
      scriptContents = await readFile(args[5], 'utf8');
      await writeFile(args.at(-1), Buffer.alloc(24));
      return { stdout: 'Blender export complete' };
    },
  });
  const result = await adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'Export/model.glb' });
  assert.equal(result.passed, true);
  assert.equal(result.qualityGate, 'PASSED');
  assert.equal(invocation.executable, 'C:/tools/blender.exe');
  assert.deepEqual(invocation.args.slice(0, 4), ['--background', '--disable-autoexec', '--python-exit-code', '17']);
  assert.equal(invocation.args[4], '--python');
  assert.equal(invocation.args[6], '--');
  assert.equal(invocation.args[7], path.join(project, 'source.blend'));
  assert.equal(validated.root, project);
  assert.equal(path.dirname(validated.relativePath), 'Export');
  assert.match(path.basename(validated.relativePath), /^\.model\.[0-9a-f-]{36}\.glb$/);
  assert.equal(await readFile(path.join(project, 'Export', 'model.glb')).then(bytes => bytes.length), 24);
  assert.match(scriptContents, /^import bpy\nimport sys\n/);
  assert.match(scriptContents, /bpy\.ops\.export_scene\.gltf/);
  await assert.rejects(() => readFile(invocation.args[5], 'utf8'), { code: 'ENOENT' });
});

test('Blender adapter refuses to overwrite an existing export', async t => {
  const { workspaceRoot, project } = await fixture(t);
  await mkdir(path.join(project, 'Export'));
  await writeFile(path.join(project, 'Export', 'model.glb'), 'user asset');
  let executed = false;
  const adapter = new BlenderEngineAdapter({ workspaceRoot, registry: registry(), execute: async () => { executed = true; return {}; } });
  await assert.rejects(() => adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'Export/model.glb' }), /refusing to overwrite/);
  assert.equal(executed, false);
  assert.equal(await readFile(path.join(project, 'Export', 'model.glb'), 'utf8'), 'user asset');
});

test('Blender adapter rejects path traversal, wrong extensions and projects outside workspace', async t => {
  const { root, workspaceRoot, project } = await fixture(t);
  const outside = path.join(root, 'outside');
  await mkdir(outside);
  const adapter = new BlenderEngineAdapter({ workspaceRoot, registry: registry() });
  await assert.rejects(() => adapter.exportGlb({ projectDirectory: project, inputPath: '../source.blend', outputPath: 'model.glb' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: '../model.glb' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportGlb({ projectDirectory: project, inputPath: 'source.obj', outputPath: 'model.glb' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportGlb({ projectDirectory: outside, inputPath: 'source.blend', outputPath: 'model.glb' }), /outside its allowed root/);
});

test('Blender adapter reports process failure and missing output without passing the quality gate', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const failing = new BlenderEngineAdapter({ workspaceRoot, registry: registry(), execute: async () => { throw new Error('Blender crashed'); } });
  const failed = await failing.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'one.glb' });
  assert.equal(failed.passed, false);
  assert.equal(failed.error, 'BLENDER_EXPORT_FAILED');
  const noOutput = new BlenderEngineAdapter({ workspaceRoot, registry: registry(), execute: async () => ({ stdout: 'finished' }) });
  const missing = await noOutput.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'two.glb' });
  assert.equal(missing.passed, false);
  assert.equal(missing.error, 'BLENDER_OUTPUT_MISSING');
});

test('Blender adapter rejects output junctions before creating anything outside the project', async t => {
  const { root, workspaceRoot, project } = await fixture(t);
  const outside = path.join(root, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(project, 'redirect'), 'junction');
  const adapter = new BlenderEngineAdapter({ workspaceRoot, registry: registry() });
  await assert.rejects(() => adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'redirect/created/model.glb' }), /symbolic link/);
  await assert.rejects(() => access(path.join(outside, 'created')));
});

test('Blender adapter publishes validated output atomically without replacing a concurrent file', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const destination = path.join(project, 'Export', 'model.glb');
  const adapter = new BlenderEngineAdapter({
    workspaceRoot, registry: registry(),
    inspector: { async validateGltf() { return { passed: true, issues: [] }; } },
    execute: async (_exe, args) => {
      await writeFile(args.at(-1), Buffer.alloc(24));
      await writeFile(destination, 'concurrent owner');
      return {};
    },
  });
  const result = await adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'Export/model.glb' });
  assert.equal(result.error, 'BLENDER_OUTPUT_CONFLICT');
  assert.equal(await readFile(destination, 'utf8'), 'concurrent owner');
  const names = await (await import('node:fs/promises')).readdir(path.dirname(destination));
  assert.deepEqual(names, ['model.glb']);
});

test('Blender adapter never publishes a GLB that fails the Khronos quality gate', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new BlenderEngineAdapter({
    workspaceRoot, registry: registry(),
    inspector: { async validateGltf() { return { passed: false, issues: [{ code: 'INVALID_GLTF' }] }; } },
    execute: async (_exe, args) => { await writeFile(args.at(-1), Buffer.alloc(24)); return {}; },
  });
  const result = await adapter.exportGlb({ projectDirectory: project, inputPath: 'source.blend', outputPath: 'Export/rejected.glb' });
  assert.equal(result.passed, false);
  assert.equal(result.qualityGate, 'FAILED');
  assert.equal(result.error, 'GLTF_VALIDATION_FAILED');
  await assert.rejects(() => access(path.join(project, 'Export', 'rejected.glb')));
  const names = await (await import('node:fs/promises')).readdir(path.join(project, 'Export'));
  assert.deepEqual(names, []);
});
