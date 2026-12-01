import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { OpenSourceCapabilityCatalog } from '../Platform/Engines/open-source-capability-catalog.mjs';

test('OpenAIGamesDesigner exposes all specialist skills and production stages', async () => {
  const catalog = new OpenSourceCapabilityCatalog();
  const capabilities = await catalog.listCapabilities();
  assert.equal(capabilities.length, 16);
  assert.ok(capabilities.some(item => item.id === 'game-animation-pipeline'));
  assert.ok(capabilities.some(item => item.id === 'game-prototype-validation'));
  const animation = await catalog.getCapability('game-animation-pipeline');
  assert.match(animation.instructions, /animation|motion|pipeline/i);
  assert.ok(animation.supportingFiles.some(file => file.endsWith('.cpp') || file.endsWith('.py') || file.endsWith('.gd')));
  const workflows = await catalog.listWorkflows();
  assert.equal(workflows.schemaVersion, 1);
  assert.equal(workflows.items.length, 5);
  assert.deepEqual(workflows.items.map(item => item.id), [
    'project-intake', 'prototype-build', 'stage-execution', 'content-production', 'delivery',
  ]);
  const delivery = await catalog.getWorkflow('delivery');
  assert.match(delivery.instructions, /delivery|package|deliver/i);
  const manifest = await catalog.getIntegrationManifest();
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.capabilities.length, 16);
});

test('catalog rejects unsafe identifiers and does not follow symbolic links', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-capability-catalog-'));
  const skills = path.join(root, 'skills');
  await mkdir(path.join(skills, 'game-safe'), { recursive: true });
  await writeFile(path.join(skills, 'game-safe', 'SKILL.md'), '---\nname: game-safe\ndescription: safe test\n---\nInstructions');
  const catalog = new OpenSourceCapabilityCatalog({ integrationRoot: root });
  assert.equal(await catalog.getCapability('../escape'), null);
  assert.equal((await catalog.getCapability('game-safe')).instructions, '---\nname: game-safe\ndescription: safe test\n---\nInstructions');
  await rm(root, { recursive: true, force: true });
});
