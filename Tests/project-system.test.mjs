import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createProjectManifest,
  loadProjectManifest,
  saveProjectManifest,
  validateProjectManifest,
} from '../Platform/ProjectSystem/manifest.mjs';

test('creates a valid Windows and Android project manifest', () => {
  const manifest = createProjectManifest({ name: '  Sample Game  ' });
  assert.equal(manifest.name, 'Sample Game');
  assert.deepEqual(manifest.targets, ['Windows', 'Android']);
  assert.deepEqual(validateProjectManifest(manifest), []);
});

test('rejects empty names and unsupported targets', () => {
  assert.throws(() => createProjectManifest({ name: '  ' }), /name is required/);
  const manifest = createProjectManifest({ name: 'Valid' });
  manifest.targets = ['iOS'];
  assert.ok(validateProjectManifest(manifest).some((error) => error.includes('unsupported target')));
});

test('saves and reloads a manifest without changing its identity', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'astra-project-'));
  try {
    const manifest = createProjectManifest({ name: 'Round Trip' });
    await saveProjectManifest(directory, manifest);
    const loaded = await loadProjectManifest(directory);
    assert.deepEqual(loaded, manifest);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('never overwrites an existing project manifest', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'astra-project-'));
  try {
    const manifest = createProjectManifest({ name: 'Protected' });
    await saveProjectManifest(directory, manifest);
    await assert.rejects(saveProjectManifest(directory, manifest), { code: 'EEXIST' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
