import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('API serves the UI and connects health, project, engine and diagnostics routes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-api-'));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'projects'),
    port: 0,
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const ui = await fetch(base + '/');
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /AstraGameStudio/);
    for (const [route, type] of [['/manifest.webmanifest', 'application/manifest+json'], ['/sw.js', 'text/javascript'], ['/icon.svg', 'image/svg+xml']]) {
      const asset = await fetch(base + route);
      assert.equal(asset.status, 200, route);
      assert.ok((asset.headers.get('content-type') || '').includes(type));
    }
    const offlineWorker = await fetch(base + '/sw.js').then(response => response.text());
    assert.match(offlineWorker, /startsWith\('\/api\/'\)/);
    assert.match(offlineWorker, /cache\.addAll\(CORE\)/);
    assert.match(offlineWorker, /astra-shell-v8/);
    assert.match(offlineWorker, /scene-transactions\.mjs/);
    const transactionModule = await fetch(base + '/scene-transactions.mjs');
    assert.equal(transactionModule.status, 200);
    assert.match(await transactionModule.text(), /class SceneTransactionEngine/);

    const health = await fetch(base + '/api/v1/health').then(r => r.json());
    assert.equal(health.status, 'ok');
    assert.equal(health.database, 'connected');

    const games = await fetch(base + '/api/v1/games').then(r => r.json());
    assert.deepEqual(games.items.map(game => game.id), ['starfall', 'coin-catcher', 'afterfall', 'afterfall-3d']);
    const afterfall3dPage = await fetch(base + '/afterfall-3d/');
    assert.equal(afterfall3dPage.status, 200);
    assert.match(await afterfall3dPage.text(), /native Godot 3D project/);

    const afterfallPage = await fetch(base + '/afterfall/');
    assert.equal(afterfallPage.status, 200);
    assert.match(await afterfallPage.text(), /AFTERFALL/);
    for (const route of ['/afterfall/afterfall.css', '/afterfall/save-system.js', '/afterfall/afterfall.js']) {
      const asset = await fetch(base + route);
      assert.equal(asset.status, 200, route);
      assert.ok((asset.headers.get('content-type') || '').startsWith(route.endsWith('.css') ? 'text/css' : 'text/javascript'));
    }

    const createdResponse = await fetch(base + '/api/v1/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'API Sample' }),
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.project.name, 'API Sample');

    const list = await fetch(base + '/api/v1/projects').then(r => r.json());
    assert.equal(list.items.length, 1);

    const engines = await fetch(base + '/api/v1/engines/unreal').then(r => r.json());
    assert.ok(Array.isArray(engines.items));

    const diagnostic = await fetch(base + '/api/v1/diagnostics/run', { method: 'POST', body: '{}' }).then(r => r.json());
    assert.ok(diagnostic.diagnostic.code);

    const backupResponse = await fetch(base + '/api/v1/database/backup', { method: 'POST' });
    assert.equal(backupResponse.status, 201);
    const backupResult = await backupResponse.json();
    assert.equal(backupResult.backup.manifest.format, 'AstraGameStudio.SQLiteBackup');
    assert.equal(backupResult.backup.manifest.schemaVersion, 10);

    const records = await fetch(base + '/api/v1/diagnostics').then(r => r.json());
    assert.ok(records.items.length >= 1);

    const launchResponse = await fetch(base + '/api/v1/engines/unreal/launch', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: created.project.id, installPath: path.join(root, 'missing-engine') }),
    });
    assert.equal(launchResponse.status, 403);
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('API rejects DNS-rebinding hosts and cross-origin browser requests', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-api-origin-'));
  const app = await createAstraApi({ databasePath: path.join(root, 'data.sqlite'), workspaceRoot: path.join(root, 'projects'), port: 0 });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  try {
    const badHost = await new Promise((resolve, reject) => {
      const request = http.get({ hostname: '127.0.0.1', port: address.port, path: '/api/v1/health', headers: { host: 'attacker.example' } }, resolve);
      request.on('error', reject);
    });
    assert.equal(badHost.statusCode, 403);
    badHost.resume();
    const badOrigin = await fetch(base + '/api/v1/health', { headers: { origin: 'https://attacker.example' } });
    assert.equal(badOrigin.status, 403);
    const localOrigin = await fetch(base + '/api/v1/health', { headers: { origin: base } });
    assert.equal(localOrigin.status, 200);
  } finally { await app.close(); await rm(root, { recursive: true, force: true }); }
});

test('project registration failure rolls back only the newly created workspace', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-api-rollback-'));
  const workspaceRoot = path.join(root, 'projects');
  const app = await createAstraApi({ databasePath: path.join(root, 'data.sqlite'), workspaceRoot, port: 0 });
  const address = await app.listen();
  try {
    app.database.db.exec("CREATE TRIGGER reject_project_insert BEFORE INSERT ON projects BEGIN SELECT RAISE(ABORT, 'forced database failure'); END;");
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/projects`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Rollback Sample' }),
    });
    assert.equal(response.status, 500);
    await assert.rejects(import('node:fs/promises').then(fs => fs.access(path.join(workspaceRoot, 'Rollback Sample'))), { code: 'ENOENT' });
    const records = app.database.db.prepare("SELECT code,details_json FROM diagnostics WHERE code='PROJECT_INDEX_FAILED'").all();
    assert.equal(records.length, 1);
    assert.equal(JSON.parse(records[0].details_json).cleanup, 'completed');
  } finally { await app.close(); await rm(root, { recursive: true, force: true }); }
});


test('API audit database failure is recorded in an append-only local fallback log', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-api-audit-'));
  const databasePath = path.join(root, 'data.sqlite');
  const app = await createAstraApi({ databasePath, workspaceRoot: path.join(root, 'projects'), port: 0 });
  const address = await app.listen();
  try {
    app.database.db.exec("CREATE TRIGGER reject_audit_insert BEFORE INSERT ON api_audit BEGIN SELECT RAISE(ABORT, 'forced audit failure'); END;");
    const response = await fetch("http://127.0.0.1:" + address.port + "/api/v1/health");
    assert.equal(response.status, 200);
    await response.json();
    let health;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const healthResponse = await fetch('http://127.0.0.1:' + address.port + '/api/v1/health');
      health = await healthResponse.json();
      if (health.audit.fallbackWrites >= 1) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(health.status, 'ok');
    assert.ok(health.audit.fallbackWrites >= 1);
    assert.equal(health.audit.fallbackWriteFailures, 0);
    const fallback = await readFile(databasePath + '.audit-fallback.jsonl', 'utf8');
    const record = JSON.parse(fallback.trim().split(String.fromCharCode(10))[0]);
    assert.equal(record.method, 'GET');
    assert.equal(record.route, '/api/v1/health');
    assert.equal(record.statusCode, 200);
    assert.equal(record.errorCode, 'AUDIT_WRITE_FAILED');
    assert.equal(Object.hasOwn(record, 'body'), false);
  } finally { await app.close(); await rm(root, { recursive: true, force: true }); }
});

test('production readiness API evaluates the checked-in game manifest and records real blockers', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-production-gate-'));
  const app = await createAstraApi({ databasePath: path.join(root, 'data.sqlite'), workspaceRoot: path.join(root, 'projects'), port: 0 });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  try {
    const response = await fetch(base + '/api/v1/games/afterfall/production-readiness');
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.readiness.gameId, 'afterfall');
    assert.equal(payload.readiness.decision, 'BLOCKED');
    assert.equal(payload.readiness.productionReady, false);
    assert.ok(payload.readiness.findings.some(item => item.code === 'RUNTIME_NOT_PRODUCTION_ENGINE'));
    assert.ok(payload.readiness.findings.some(item => item.code === 'ENGINE_BUILD_NOT_VERIFIED'));
    assert.ok(payload.readiness.findings.some(item => item.code === 'RELEASE_EVIDENCE_INCOMPLETE'));
    const diagnostics = await fetch(base + '/api/v1/diagnostics').then(result => result.json());
    assert.ok(diagnostics.items.some(item => item.code === 'GAME_PRODUCTION_GATE_BLOCKED'));
    const missing = await fetch(base + '/api/v1/games/not-a-game/production-readiness');
    assert.equal(missing.status, 404);
  } finally { await app.close(); await rm(root, { recursive: true, force: true }); }
});


test('Godot Afterfall 3D is registered and its native project readiness is blocked until a verified import and release evidence exist', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-godot-game-'));
  const app = await createAstraApi({ databasePath: path.join(root, 'data.sqlite'), workspaceRoot: path.join(root, 'projects'), port: 0 });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  try {
    const games = await fetch(base + '/api/v1/games').then(response => response.json());
    assert.ok(games.items.some(game => game.id === 'afterfall-3d' && game.runtime === 'godot-4' && game.entry === '/afterfall-3d/'));
    const launch = await fetch(base + '/afterfall-3d/');
    assert.equal(launch.status, 200);
    assert.match(await launch.text(), /This is the native Godot 3D project/);
    const response = await fetch(base + '/api/v1/games/afterfall-3d/production-readiness');
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.readiness.decision, 'BLOCKED');
    assert.equal(payload.readiness.productionReady, false);
    assert.ok(payload.readiness.findings.some(item => item.code === 'ENGINE_BUILD_NOT_VERIFIED'));
    assert.ok(payload.readiness.findings.some(item => item.code === 'GAME_STATUS_NOT_RELEASE_CANDIDATE'));
  } finally { await app.close(); await rm(root, { recursive: true, force: true }); }
});
