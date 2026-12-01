import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('API exposes local open-source integration status and rejects unknown IDs', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-integration-api-'));
  const app = await createAstraApi({ databasePath: path.join(root, 'data.sqlite'), workspaceRoot: path.join(root, 'projects'), port: 0 });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const screen = await fetch(base + '/screens/integrations.mjs');
    assert.equal(screen.status, 200);
    assert.match(await screen.text(), /Open Source Integrations/);
    const response = await fetch(base + '/api/v1/integrations');
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.mode, 'local-first');
    assert.equal(body.summary.total, 6);
    assert.deepEqual(body.items.map(item => item.id), ['godot', 'blender', 'krita', 'material-maker', 'tracy', 'playwright']);
    assert.ok(body.items.every(item => ['ready', 'not-installed'].includes(item.status)));
    const playwright = await fetch(base + '/api/v1/integrations/playwright');
    assert.equal(playwright.status, 200);
    assert.equal((await playwright.json()).id, 'playwright');
    const unknown = await fetch(base + '/api/v1/integrations/not-real');
    assert.equal(unknown.status, 404);
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

