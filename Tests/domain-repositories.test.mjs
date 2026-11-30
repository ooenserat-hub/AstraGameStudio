import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseConnection } from '../Platform/Database/connection.mjs';
import { ProjectRepository } from '../Platform/Database/repositories/project-repository.mjs';
import {
  AssetRepository, PluginRepository, TaskRepository, AgentRunRepository,
  EngineInstallationRepository, SettingsRepository,
} from '../Platform/Database/repositories/domain-repositories.mjs';

test('domain repositories persist assets, plugins, tasks, agent runs, engines and settings', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-domain-db-'));
  const database = new DatabaseConnection(path.join(root, 'test.sqlite'));
  try {
    await database.migrate();
    const projects = new ProjectRepository(database.db);
    const project = projects.create({ name: 'Domain Test', directory: path.join(root, 'Domain Test') });

    const assets = new AssetRepository(database.db);
    const asset = assets.create({ projectId: project.id, relativePath: 'Content/Map.umap', assetType: 'level', metadata: { size: 10 } });
    assert.equal(assets.list(project.id)[0].metadata.size, 10);

    const plugins = new PluginRepository(database.db);
    assert.equal(plugins.setEnabled({ projectId: project.id, pluginKey: 'AstraTools', enabled: true }).enabled, true);
    assert.equal(plugins.list(project.id)[0].plugin_key, 'AstraTools');

    const tasks = new TaskRepository(database.db);
    const task = tasks.create({ projectId: project.id, title: 'Validate scene', taskType: 'scene-validation' });
    assert.equal(tasks.list(project.id)[0].id, task.id);
    assert.equal(tasks.updateStatus(task.id, 'running').status, 'running');
    assert.equal(tasks.updateStatus(task.id, 'completed', { passed: true }).status, 'completed');

    const agents = new AgentRunRepository(database.db);
    const run = agents.create({ taskId: task.id, agentType: 'test-agent' });
    assert.equal(agents.list(task.id)[0].id, run.id);

    const engines = new EngineInstallationRepository(database.db);
    engines.upsert({ version: '5.x', installPath: path.join(root, 'UE_5.x'), validationStatus: 'valid', validation: { editor: true } });
    assert.equal(engines.list()[0].validation.editor, true);

    const settings = new SettingsRepository(database.db);
    settings.set('ui.theme', 'light');
    assert.equal(settings.get('ui.theme').value, 'light');
  } finally { database.close(); await rm(root, { recursive: true, force: true }); }
});
