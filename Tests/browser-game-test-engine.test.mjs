import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserGameTestEngine } from '../Platform/Engines/browser-game-test-engine.mjs';

test('Playwright browser game engine exposes pinned provenance and local browser discovery', async () => {
  const engine = new BrowserGameTestEngine();
  assert.equal(engine.metadata.id, 'playwright-browser-game-test');
  assert.equal(engine.metadata.license, 'Apache-2.0');
  assert.equal(engine.metadata.version, '1.65.1');
  assert.equal(engine.metadata.requiresBundledBrowser, false);
  assert.equal(engine.metadata.gameplayScenarioSdkVersion, '1.0.0');
  const browser = await engine.discoverBrowser();
  assert.equal(typeof browser.available, 'boolean');
  if (browser.available) assert.ok(browser.executablePath);
});

test('browser game engine rejects remote targets, traversal, and unsupported keyboard actions', async () => {
  const engine = new BrowserGameTestEngine({ browserCandidates: [] });
  assert.throws(() => engine.validateTarget('https://example.com', '/game/'), /local loopback/);
  assert.throws(() => engine.validateTarget('http://127.0.0.1:8790', '/../secret'), /safe absolute local game route/);
  assert.throws(() => engine.validateTarget('http://127.0.0.1:8790', '/%2e%2e/secret'), /safe absolute local game route/);
  assert.throws(() => engine.validateTarget('http://127.0.0.1:8790/path', '/game/'), /local loopback/);
  await assert.rejects(() => engine.runSmokeTest({ projectDirectory: process.cwd(), baseUrl: 'http://127.0.0.1:8790', expectedHud: { arbitrary: 'value' } }), /Expected HUD assertions/);
  await assert.rejects(() => engine.runSmokeTest({ projectDirectory: process.cwd(), baseUrl: 'http://127.0.0.1:8790', gameplayScenario: 'arbitrary-code' }), /Unsupported deterministic gameplay scenario/);
  await assert.rejects(() => engine.runSmokeTest({
    projectDirectory: process.cwd(),
    baseUrl: 'http://127.0.0.1:8790',
    keyboardActions: ['F12'],
  }), /unsupported key/);
});

