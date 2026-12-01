import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BrowserGameTestEngine } from '../Platform/Engines/browser-game-test-engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../Games/Afterfall');
const FILES = new Map([
  ['/afterfall/', ['index.html', 'text/html; charset=utf-8']],
  ['/afterfall/afterfall.css', ['afterfall.css', 'text/css; charset=utf-8']],
  ['/afterfall/save-system.js', ['save-system.js', 'text/javascript; charset=utf-8']],
  ['/afterfall/afterfall.js', ['afterfall.js', 'text/javascript; charset=utf-8']],
]);

test('Afterfall completes desktop and mobile gameplay acceptance scenarios', async () => {
  const evidenceRoot = await mkdtemp(path.join(os.tmpdir(), 'astra-afterfall-e2e-'));
  await mkdir(path.join(evidenceRoot, '.astra'), { recursive: true });
  const server = http.createServer(async (request, response) => {
    const entry = FILES.get(new URL(request.url, 'http://127.0.0.1').pathname);
    if (!entry) {
      response.writeHead(404);
      response.end('not found');
      return;
    }
    try {
      const body = await readFile(path.join(ROOT, entry[0]));
      response.writeHead(200, { 'content-type': entry[1], 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(500);
      response.end('asset read failed');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const address = server.address();
    const engine = new BrowserGameTestEngine();
    const report = await engine.runSmokeTest({
      projectDirectory: evidenceRoot,
      baseUrl: 'http://127.0.0.1:' + address.port,
      gamePath: '/afterfall/',
      startSelector: '#start',
      canvasSelector: '#world',
      expectedHud: { health: '100', stamina: '100', scrap: '0', kills: '0', wave: '1' },
      gameplayScenario: 'afterfall-survival',
    });
    assert.equal(report.passed, true, JSON.stringify(report.runs.map(run => ({
      viewport: run.viewport.name,
      error: run.error,
      consoleErrors: run.consoleErrors,
      pageErrors: run.pageErrors,
      httpErrors: run.httpErrors,
      gameplayAssertions: run.gameplayAssertions,
      scenarioAssertions: run.scenarioAssertions,
      touchAssertions: run.touchAssertions,
    })), null, 2));
    assert.equal(report.runCount, 2);
    assert.equal(report.passedRuns, 2);
    assert.ok(report.runs.every(run => run.screenshot?.sizeBytes > 0));
    assert.ok(report.runs.every(run => run.performanceMetrics.framesPerSecond > 0));
    assert.ok(report.runs.every(run => run.scenarioAssertions.length >= 6));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(evidenceRoot, { recursive: true, force: true });
  }
});
