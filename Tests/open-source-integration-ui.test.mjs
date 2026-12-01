import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createAstraApi } from '../Platform/Api/server.mjs';
import { BrowserGameTestEngine } from '../Platform/Engines/browser-game-test-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('../Integrations/PlaywrightCore/package/index.js');

test('Open Source Integrations screen displays live local runtime status in the browser', async t => {
  const detector = new BrowserGameTestEngine();
  const browserInfo = await detector.discoverBrowser();
  if (!browserInfo.available) return t.skip('No local Chromium-compatible browser installed');
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-integration-ui-'));
  const app = await createAstraApi({ databasePath: path.join(root, 'data.sqlite'), workspaceRoot: path.join(root, 'projects'), port: 0 });
  const address = await app.listen();
  const created = await fetch(`http://127.0.0.1:${address.port}/api/v1/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Tracy UI Fixture' }) });
  assert.equal(created.status, 201);
  const project = (await created.json()).project;
  const browser = await chromium.launch({ executablePath: browserInfo.executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], timeout: 20000 });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.waitForFunction(() => window.__astraReady === true);
    await page.click('nav button[data-screen="integrations"]');
    await page.getByRole('heading', { name: 'Open Source Integrations' }).waitFor();
    await page.locator('#integration-list article').first().waitFor();
    const text = await page.locator('#screen').innerText();
    for (const name of ['Godot Engine', 'Blender', 'Krita', 'Material Maker', 'Tracy Profiler', 'Playwright']) assert.match(text, new RegExp(name));
    assert.match(text, /Not Installed/);
    assert.match(text, /Apache-2.0/);
    assert.match(text, /Source pinned/);
    assert.doesNotMatch(text, /Source revision not pinned/);
    assert.match(text, /Host constraint/);
    assert.match(text, /4 GB minimum/);
    assert.match(text, /source tree/);
    const projectSelect = page.locator('select[aria-label="Project for Tracy inspection"]');
    await projectSelect.selectOption(project.id);
    await page.getByRole('button', { name: 'Inspect project' }).click();
    await page.getByText(/Status: needs-integration/).waitFor();
    await page.getByRole('button', { name: 'Generate C\+\+ overlay' }).click();
    await page.getByText(/Generated AstraGenerated\/Tracy/).waitFor();
    await access(path.join(project.directory, 'AstraGenerated', 'Tracy', 'AstraTracy.hpp'));
    await access(path.join(project.directory, 'AstraGenerated', 'Tracy', 'tracy-integration.cmake'));
  } finally {
    await browser.close();
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});
