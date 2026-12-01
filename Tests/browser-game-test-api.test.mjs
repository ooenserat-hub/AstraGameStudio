import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';
import { BrowserGameTestEngine } from '../Platform/Engines/browser-game-test-engine.mjs';

test('Task Engine runs Playwright gameplay smoke tests on desktop and mobile', async t => {
  const browser = await new BrowserGameTestEngine().discoverBrowser();
  if (!browser.available) return t.skip('A local Chrome or Edge executable is not installed');
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-browser-game-test-'));
  const app = await createAstraApi({
    databasePath: path.join(root, 'data.sqlite'),
    workspaceRoot: path.join(root, 'projects'),
    port: 0,
  });
  const address = await app.listen();
  const base = 'http://127.0.0.1:' + address.port;
  const call = async (route, method = 'GET', body) => fetch(base + route, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    const projectResponse = await call('/api/v1/projects', 'POST', { name: 'Browser Gameplay Quality Gate' });
    assert.equal(projectResponse.status, 201);
    const project = (await projectResponse.json()).project;
    const taskResponse = await call('/api/v1/tasks', 'POST', {
      projectId: project.id,
      title: 'Run Starfall desktop and mobile smoke tests',
      taskType: 'playable-game-smoke-test',
      input: { gameId: 'starfall' },
    });
    assert.equal(taskResponse.status, 201);
    const task = (await taskResponse.json()).task;
    const executionResponse = await call('/api/v1/tasks/' + task.id + '/execute', 'POST', {});
    assert.equal(executionResponse.status, 200, await executionResponse.clone().text());
    const execution = await executionResponse.json();
    assert.equal(execution.status, 'completed', JSON.stringify(execution.error));
    const result = execution.result;
    assert.equal(result.gameId, 'starfall');
    assert.equal(result.qualityGate, 'PASSED', JSON.stringify(result.report, null, 2));
    assert.equal(result.report.runCount, 2);
    assert.equal(result.report.passedRuns, 2);
    assert.equal(result.report.failedRuns, 0);
    assert.ok(result.report.browser.version);
    for (const run of result.report.runs) {
      assert.equal(run.httpStatus, 200);
      assert.equal(run.gameStarted, true);
      assert.ok(run.canvas.width > 0);
      assert.ok(run.canvas.height > 0);
      assert.equal(run.canvasLayoutPassed, true);
      assert.deepEqual({ score: run.initialHudMetrics.score, lives: run.initialHudMetrics.lives, level: run.initialHudMetrics.level, overlayHidden: run.initialHudMetrics.overlayHidden }, { score: '0', lives: '3', level: '1', overlayHidden: true });
      assert.deepEqual(run.gameplayAssertions, [
        { key: 'score', expected: '0', actual: '0', passed: true },
        { key: 'lives', expected: '3', actual: '3', passed: true },
        { key: 'level', expected: '1', actual: '1', passed: true },
        { key: 'overlayHidden', expected: true, actual: true, passed: true },
      ]);
      assert.deepEqual(run.scenarioAssertions.map(item => item.key), ['keyboardMovement', 'firingAndScoring', 'collisionAndLifeLoss', 'gameOverOverlay', 'restartReset', 'collisionNearMiss', 'collisionExactBoundary', 'collisionOverlap']);
      assert.ok(run.scenarioAssertions.every(item => item.passed), JSON.stringify(run.scenarioAssertions));
      assert.ok(run.scenarioSteps.length >= 20, JSON.stringify(run.scenarioSteps));
      assert.ok(run.scenarioSteps.every(step => step.status === 'passed'), JSON.stringify(run.scenarioSteps));
      assert.ok(run.scenarioDurationMs > 0);
      assert.deepEqual(run.scenarioEvidence.map(item => item.name), ['collision-boundary-matrix']);
      if (run.viewport.mobile) assert.deepEqual(run.touchAssertions.map(item => item.key), ['touchPointerControl']);
      assert.ok(run.touchAssertions.every(item => item.passed), JSON.stringify(run.touchAssertions));
      assert.ok(run.performanceMetrics.frameCount > 0, JSON.stringify(run.performanceMetrics));
      assert.equal(run.performanceMetrics.documentVisibility, 'visible');
      assert.ok(run.performanceMetrics.framesPerSecond > 0);
      assert.deepEqual(run.consoleErrors, []);
      assert.deepEqual(run.pageErrors, []);
      assert.deepEqual(run.failedRequests, []);
      assert.deepEqual(run.httpErrors, []);
      assert.ok(run.screenshot.sizeBytes > 1000);
      const screenshotPath = path.resolve(project.directory, run.screenshot.path);
      assert.ok(screenshotPath.startsWith(path.resolve(project.directory) + path.sep));
      const bytes = await readFile(screenshotPath);
      assert.equal(bytes.length, run.screenshot.sizeBytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), run.screenshot.sha256);
      assert.ok((await stat(screenshotPath)).isFile());
    }
    const gamesResponse = await call('/api/v1/games');
    assert.equal(gamesResponse.status, 200);
    assert.deepEqual((await gamesResponse.json()).items.map(game => game.id), ['starfall', 'coin-catcher', 'afterfall', 'afterfall-3d']);
    for (const [route, marker] of [['/coin-catcher/', 'COIN CATCHER'], ['/coin-catcher.css', 'touch-action:none'], ['/coin-catcher.js', '__ASTRA_GAME_TEST__']]) {
      const assetResponse = await call(route);
      assert.equal(assetResponse.status, 200, route);
      assert.ok((await assetResponse.text()).includes(marker), route);
    }
    const coinTaskResponse = await call('/api/v1/tasks', 'POST', {
      projectId: project.id, title: 'Run Coin Catcher desktop and mobile SDK scenario',
      taskType: 'playable-game-smoke-test', input: { gameId: 'coin-catcher' },
    });
    assert.equal(coinTaskResponse.status, 201);
    const coinTask = (await coinTaskResponse.json()).task;
    const coinExecutionResponse = await call('/api/v1/tasks/' + coinTask.id + '/execute', 'POST', {});
    assert.equal(coinExecutionResponse.status, 200, await coinExecutionResponse.clone().text());
    const coinExecution = await coinExecutionResponse.json();
    assert.equal(coinExecution.status, 'completed', JSON.stringify(coinExecution.error));
    const coinResult = coinExecution.result;
    assert.equal(coinResult.gameId, 'coin-catcher');
    assert.equal(coinResult.qualityGate, 'PASSED', JSON.stringify(coinResult.report, null, 2));
    assert.equal(coinResult.report.runCount, 2);
    assert.equal(coinResult.report.passedRuns, 2);
    for (const run of coinResult.report.runs) {
      assert.equal(run.httpStatus, 200);
      assert.equal(run.gameStarted, true);
      assert.equal(run.initialHudMetrics.overlayHidden, true);
      assert.deepEqual(run.scenarioAssertions.map(item => item.key), [
        'keyboardMovement', 'coinCollectionScore', 'coinCollectionRemovesCoin',
        'scoreAfterFiveCoins', 'levelProgressionAtFiftyPoints', 'hazardCostsOneLife', 'gameRemainsActiveAfterOneHit',
      ]);
      assert.ok(run.scenarioAssertions.every(item => item.passed), JSON.stringify(run.scenarioAssertions));
      assert.ok(run.scenarioSteps.length >= 10);
      assert.ok(run.scenarioSteps.every(step => step.status === 'passed'), JSON.stringify(run.scenarioSteps));
      assert.deepEqual(run.scenarioEvidence.map(item => item.name), ['coin-catcher-gameplay']);
      if (run.viewport.mobile) assert.deepEqual(run.touchAssertions.map(item => item.key), ['touchPointerControl']);
      assert.ok(run.touchAssertions.every(item => item.passed), JSON.stringify(run.touchAssertions));
      assert.deepEqual(run.consoleErrors, []);
      assert.deepEqual(run.pageErrors, []);
      assert.deepEqual(run.failedRequests, []);
      assert.deepEqual(run.httpErrors, []);
    }
    const unknownProfileTaskResponse = await call('/api/v1/tasks', 'POST', {
      projectId: project.id, title: 'Reject unregistered game profile',
      taskType: 'playable-game-smoke-test', input: { gameId: 'not-registered' },
    });
    assert.equal(unknownProfileTaskResponse.status, 201);
    const unknownProfileTask = (await unknownProfileTaskResponse.json()).task;
    const unknownProfileExecution = await call('/api/v1/tasks/' + unknownProfileTask.id + '/execute', 'POST', {});
    assert.equal(unknownProfileExecution.status, 422);
    const unknownProfileResult = await unknownProfileExecution.json();
    assert.equal(unknownProfileResult.status, 'failed');
    assert.match(unknownProfileResult.error.message, /No browser test profile is registered/);

    const agentRuns = await call('/api/v1/agent-runs?taskId=' + task.id);
    assert.equal(agentRuns.status, 200);
    assert.equal((await agentRuns.json()).items.length, 1);
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});
