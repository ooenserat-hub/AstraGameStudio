import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, symlink, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GodotEngineAdapter } from '../Platform/Engines/godot-engine-adapter.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-godot-adapter-'));
  const project = path.join(root, 'workspace', 'Demo');
  await mkdir(project, { recursive: true });
  await writeFile(path.join(project, 'project.godot'), 'config_version=5\n[application]\nconfig/name="Demo"\n');
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, workspaceRoot: path.join(root, 'workspace'), project };
}

function fakeRegistry({ installed = true } = {}) {
  return {
    async get() { return { id: 'godot', executableFound: installed, status: installed ? 'ready' : 'not-installed' }; },
    async resolveExecutable() { return installed ? { path: 'C:/tools/godot.exe', source: 'fixture' } : null; },
  };
}

test('Godot adapter validates a project without requiring a Godot installation', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new GodotEngineAdapter({ workspaceRoot, registry: fakeRegistry({ installed: false }) });
  const result = await adapter.executeProject({ projectDirectory: project, operation: 'run' });
  assert.equal(result.blocked, true);
  assert.equal(result.error, 'GODOT_NOT_INSTALLED');
});

test('Godot import uses fixed headless CLI arguments and reports execution evidence', async t => {
  const { workspaceRoot, project } = await fixture(t);
  let invocation;
  const adapter = new GodotEngineAdapter({
    workspaceRoot,
    registry: fakeRegistry(),
    execute: async (executable, args, options) => { invocation = { executable, args, options }; return { stdout: 'Godot Engine v4.x' }; },
  });
  const result = await adapter.executeProject({ projectDirectory: project, operation: 'import' });
  assert.equal(result.passed, true);
  assert.equal(invocation.executable, 'C:/tools/godot.exe');
  assert.deepEqual(invocation.args, ['--headless', '--editor', '--path', project, '--quit']);
  assert.ok(invocation.options.timeout <= 600000);
});

test('Godot export requires a declared preset and confines output to the project', async t => {
  const { workspaceRoot, project } = await fixture(t);
  await writeFile(path.join(project, 'export_presets.cfg'), '[preset.0]\nname="Windows Desktop"\n');
  let args;
  const adapter = new GodotEngineAdapter({ workspaceRoot, registry: fakeRegistry(), execute: async (_exe, value) => { args = value; return {}; } });
  const result = await adapter.executeProject({ projectDirectory: project, operation: 'export', preset: 'Windows Desktop', outputPath: 'Builds/demo.exe' });
  assert.equal(result.passed, true);
  assert.equal(args[3], '--export-release');
  assert.equal(args[4], 'Windows Desktop');
  const rootExport = await adapter.executeProject({ projectDirectory: project, operation: 'export', preset: 'Windows Desktop', outputPath: 'demo-root.exe' });
  assert.equal(rootExport.passed, true);
  await assert.rejects(() => adapter.executeProject({ projectDirectory: project, operation: 'export', preset: 'Missing', outputPath: 'Builds/demo.exe' }), /preset is not defined/);
  await assert.rejects(() => adapter.executeProject({ projectDirectory: project, operation: 'export', preset: 'Windows Desktop', outputPath: '../outside.exe' }), /safe project-relative path/);
});

test('Godot adapter rejects projects outside workspace and malformed project files', async t => {
  const { root, workspaceRoot, project } = await fixture(t);
  const outside = path.join(root, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'project.godot'), 'config_version=5');
  const adapter = new GodotEngineAdapter({ workspaceRoot, registry: fakeRegistry() });
  await assert.rejects(() => adapter.executeProject({ projectDirectory: outside, operation: 'run' }), /inside the configured workspace/);
  await writeFile(path.join(project, 'project.godot'), '[application]\nconfig/name="Broken"');
  await assert.rejects(() => adapter.executeProject({ projectDirectory: project, operation: 'run' }), /valid config_version/);
});

test('Godot adapter converts process failures into explicit failed execution reports', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new GodotEngineAdapter({ workspaceRoot, registry: fakeRegistry(), execute: async () => { throw Object.assign(new Error('fixture crash'), { stderr: 'Godot crashed', code: 1 }); } });
  const result = await adapter.executeProject({ projectDirectory: project, operation: 'run' });
  assert.equal(result.passed, false);
  assert.equal(result.error, 'GODOT_PROCESS_FAILED');
  assert.match(result.message, /Godot crashed/);
});


test('Godot export rejects output junctions before creating directories outside the project', async t => {
  const { root, workspaceRoot, project } = await fixture(t);
  const outside = path.join(root, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(project, 'redirect'), 'junction');
  await writeFile(path.join(project, 'export_presets.cfg'), '[preset.0]\nname="Windows Desktop"\n');
  let executed = false;
  const adapter = new GodotEngineAdapter({
    workspaceRoot, registry: fakeRegistry(),
    execute: async () => { executed = true; return {}; },
  });
  await assert.rejects(
    () => adapter.executeProject({
      projectDirectory: project, operation: 'export',
      preset: 'Windows Desktop', outputPath: 'redirect/created/demo.exe',
    }),
    /symbolic link/,
  );
  assert.equal(executed, false);
  await assert.rejects(() => access(path.join(outside, 'created')));
});
