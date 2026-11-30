import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createProjectWorkspace,
  listProjectWorkspaces,
  resolveProjectDirectory,
  validateProjectDirectoryName,
} from '../Platform/ProjectSystem/workspace.mjs';

test('accepts safe project folder names and rejects traversal or reserved names', () => {
  assert.equal(validateProjectDirectoryName('My Game_01'), null);
  assert.match(validateProjectDirectoryName('../outside'), /Use 1-64/);
  assert.match(validateProjectDirectoryName('CON'), /reserved/);
  assert.throws(() => resolveProjectDirectory('C:/workspace', '..'), /Use 1-64/);
});

test('resolves a project directory directly under the workspace root', () => {
  const root = path.resolve('workspace-test-root');
  assert.equal(resolveProjectDirectory(root, 'Racing Game'), path.join(root, 'Racing Game'));
});

test('creates a workspace and writes a valid manifest', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-workspace-'));
  try {
    const result = await createProjectWorkspace(root, { name: 'Racing Game' });
    assert.equal(path.basename(result.directory), 'Racing Game');
    assert.equal(result.manifest.name, 'Racing Game');
    assert.deepEqual(result.manifest.targets, ['Windows', 'Android']);
    const unrealProject = JSON.parse(await readFile(path.join(result.directory, 'Racing Game.uproject'), 'utf8'));
    assert.equal(unrealProject.FileVersion, 3);
    assert.deepEqual(unrealProject.Modules, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('refuses to overwrite an existing workspace', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-workspace-'));
  try {
    await createProjectWorkspace(root, { name: 'Protected' });
    await assert.rejects(createProjectWorkspace(root, { name: 'Protected' }), { code: 'EEXIST' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('lists valid projects and reports malformed manifests', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-workspace-'));
  try {
    await createProjectWorkspace(root, { name: 'Alpha' });
    await mkdir(path.join(root, 'Notes'));
    await mkdir(path.join(root, 'Broken'));
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path.join(root, 'Broken', 'astra.project.json'), '{"schemaVersion":99}');
    const projects = await listProjectWorkspaces(root);
    assert.equal(projects.length, 2);
    assert.equal(projects.find((p) => p.manifest?.name === 'Alpha')?.invalid, undefined);
    assert.equal(projects.find((p) => p.invalid)?.invalid, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
