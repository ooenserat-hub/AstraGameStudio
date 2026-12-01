import { access, mkdir, lstat, realpath, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { hasGameplayScenario, runGameplayScenario } from './gameplay-scenario-registry.mjs';
import { GAMEPLAY_SCENARIO_SDK_VERSION } from './gameplay-scenario-sdk.mjs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLAYWRIGHT_ENTRY = path.resolve(HERE, '../../Integrations/PlaywrightCore/package/index.js');
const require = createRequire(import.meta.url);
const { chromium } = require(PLAYWRIGHT_ENTRY);
const MAX_ERRORS = 50;
const ALLOWED_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'a', 'd', 'w', 's']);

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function boundedText(value, max = 500) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export class BrowserGameTestEngine {
  constructor({ browserCandidates } = {}) {
    this.browserCandidates = browserCandidates || [
      process.env.ASTRA_BROWSER_EXECUTABLE,
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe') : null,
      process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe') : null,
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
      process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/microsoft-edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean);
  }

  get metadata() {
    return {
      id: 'playwright-browser-game-test',
      name: 'Playwright Browser Game Test Engine',
      version: require(path.resolve(HERE, '../../Integrations/PlaywrightCore/package/package.json')).version,
      license: 'Apache-2.0',
      sourceRepository: 'https://github.com/microsoft/playwright',
      runtime: 'playwright-core',
      browserEngine: 'chromium',
      requiresBundledBrowser: false,
      gameplayScenarioSdkVersion: GAMEPLAY_SCENARIO_SDK_VERSION,
    };
  }

  async discoverBrowser() {
    for (const candidate of this.browserCandidates) {
      try {
        await access(candidate);
        const info = await lstat(candidate);
        if (info.isFile() && !info.isSymbolicLink()) {
          return { available: true, executablePath: candidate, browser: 'chromium-compatible' };
        }
      } catch { /* Try the next locally installed browser. */ }
    }
    return { available: false, executablePath: null, browser: null };
  }

  validateTarget(baseUrl, gamePath) {
    let parsed;
    try { parsed = new URL(baseUrl); }
    catch { throw Object.assign(new Error('A valid local browser-test base URL is required'), { status: 400 }); }
    if (!['http:', 'https:'].includes(parsed.protocol) ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) ||
        parsed.pathname !== '/' || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw Object.assign(new Error('Browser game tests may only target a local loopback origin'), { status: 403 });
    }
    let decodedPath;
    try { decodedPath = decodeURIComponent(gamePath); }
    catch { throw Object.assign(new Error('Game route contains invalid percent encoding'), { status: 400 }); }
    if (typeof gamePath !== 'string' || !gamePath.startsWith('/') ||
        decodedPath.includes('\\') || decodedPath.includes('\0') || decodedPath.includes('?') || decodedPath.includes('#') ||
        decodedPath.split('/').some(part => part === '..' || part === '.')) {
      throw Object.assign(new Error('A safe absolute local game route is required'), { status: 400 });
    }
    return { origin: parsed.origin, gamePath };
  }

  async evidenceDirectory(projectDirectory, relativeDirectory = '.astra/quality/browser') {
    const root = await realpath(projectDirectory);
    const target = path.resolve(root, relativeDirectory);
    if (!isInside(root, target)) throw Object.assign(new Error('Browser evidence directory escapes the project'), { status: 400 });
    await mkdir(target, { recursive: true });
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isDirectory()) throw Object.assign(new Error('Browser evidence directory is unsafe'), { status: 400 });
    const resolved = await realpath(target);
    if (!isInside(root, resolved)) throw Object.assign(new Error('Browser evidence directory resolves outside the project'), { status: 400 });
    return { root, directory: resolved };
  }

  async runSmokeTest({
    projectDirectory,
    baseUrl,
    gamePath = '/game/',
    startSelector = null,
    canvasSelector = 'canvas',
    expectedHud = null,
    gameplayScenario = null,
    keyboardActions = ['ArrowLeft', 'Space'],
    viewports = [
      { name: 'desktop', width: 1280, height: 800, isMobile: false, hasTouch: false },
      { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true },
    ],
    evidenceDirectory = '.astra/quality/browser',
    navigationTimeoutMs = 20000,
  }) {
    const target = this.validateTarget(baseUrl, gamePath);
    if (!Array.isArray(viewports) || viewports.length < 1 || viewports.length > 4) {
      throw Object.assign(new Error('One to four browser viewports are required'), { status: 400 });
    }
    if (!Array.isArray(keyboardActions) || keyboardActions.some(key => !ALLOWED_KEYS.has(key))) {
      throw Object.assign(new Error('Browser test keyboard actions contain an unsupported key'), { status: 400 });
    }
    if (typeof canvasSelector !== 'string' || !/^#[a-zA-Z0-9_-]+$|^canvas$/.test(canvasSelector)) {
      throw Object.assign(new Error('Canvas selector must be a simple ID or canvas selector'), { status: 400 });
    }
    if (expectedHud !== null && (!expectedHud || typeof expectedHud !== 'object' || Array.isArray(expectedHud) ||
        Object.keys(expectedHud).some(key => !['score', 'lives', 'level', 'overlayHidden', 'health', 'stamina', 'scrap', 'kills', 'wave'].includes(key)) ||
        Object.values(expectedHud).some(value => typeof value !== 'string' && typeof value !== 'boolean'))) {
      throw Object.assign(new Error('Expected HUD assertions contain an unsupported field or value type'), { status: 400 });
    }
    if (!hasGameplayScenario(gameplayScenario)) {
      throw Object.assign(new Error('Unsupported deterministic gameplay scenario'), { status: 400 });
    }
    if (startSelector !== null && (typeof startSelector !== 'string' || !/^#[a-zA-Z0-9_-]+$/.test(startSelector))) {
      throw Object.assign(new Error('Start selector must be a simple element ID'), { status: 400 });
    }

    const browserInfo = await this.discoverBrowser();
    if (!browserInfo.available) throw Object.assign(new Error('No supported local Chrome or Edge executable was discovered'), { status: 422 });
    const evidence = await this.evidenceDirectory(projectDirectory, evidenceDirectory);
    const browser = await chromium.launch({
      executablePath: browserInfo.executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      timeout: 20000,
    });
    const runs = [];
    const startedAt = Date.now();
    let browserVersion = null;
    try {
      browserVersion = browser.version();
      for (const viewport of viewports) {
        if (!viewport || !/^[a-z0-9-]{1,24}$/.test(viewport.name) ||
            !Number.isInteger(viewport.width) || viewport.width < 320 || viewport.width > 2560 ||
            !Number.isInteger(viewport.height) || viewport.height < 320 || viewport.height > 2560) {
          throw Object.assign(new Error('Browser viewport definition is invalid'), { status: 400 });
        }
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          isMobile: viewport.isMobile === true,
          hasTouch: viewport.hasTouch === true,
          deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        const consoleErrors = [];
        const pageErrors = [];
        const failedRequests = [];
        const httpErrors = [];
        page.on('console', message => {
          if (message.type() === 'error' && consoleErrors.length < MAX_ERRORS) consoleErrors.push(boundedText(message.text()));
        });
        page.on('pageerror', error => {
          if (pageErrors.length < MAX_ERRORS) pageErrors.push(boundedText(error.message));
        });
        page.on('requestfailed', request => {
          if (failedRequests.length < MAX_ERRORS) failedRequests.push({
            url: boundedText(request.url(), 1000),
            error: boundedText(request.failure()?.errorText),
          });
        });
        page.on('response', response => {
          if (response.status() >= 400 && httpErrors.length < MAX_ERRORS) {
            httpErrors.push({ status: response.status(), url: boundedText(response.url(), 1000) });
          }
        });

        let response;
        let gameStarted = startSelector === null;
        let canvas = null;
        let metrics = null;
        let initialHudMetrics = null;
        let performanceMetrics = null;
        let navigationError = null;
        let scenarioAssertions = [];
        let scenarioReport = null;
        let touchAssertions = [];
        try {
          response = await page.goto(target.origin + target.gamePath + (gameplayScenario ? '?astraTest=1' : ''), {
            waitUntil: 'networkidle',
            timeout: navigationTimeoutMs,
          });
          if (startSelector) {
            const start = page.locator(startSelector);
            if (await start.count() > 0 && await start.isVisible()) {
              await start.click({ timeout: 5000 });
              gameStarted = true;
            }
          }
          const gameCanvas = page.locator(canvasSelector);
          if (await gameCanvas.count() > 0 && await gameCanvas.first().isVisible()) {
            canvas = await gameCanvas.first().evaluate(element => ({
              width: element.width || 0,
              height: element.height || 0,
              clientWidth: Math.round(element.getBoundingClientRect().width),
              clientHeight: Math.round(element.getBoundingClientRect().height),
            }));
          }
          initialHudMetrics = await page.evaluate(({ selector }) => {
            const element = document.querySelector(selector);
            const text = id => document.getElementById(id)?.textContent?.trim() ?? null;
            return {
              canvasCount: document.querySelectorAll(selector).length,
              canvasWidth: element?.width ?? 0,
              canvasHeight: element?.height ?? 0,
              canvasClientWidth: element ? Math.round(element.getBoundingClientRect().width) : 0,
              canvasClientHeight: element ? Math.round(element.getBoundingClientRect().height) : 0,
              overlayHidden: document.querySelector('#overlay')?.classList.contains('hidden') ?? null,
              score: text('score'), lives: text('lives'), level: text('level'),
              health: text('health'), stamina: text('stamina'), scrap: text('scrap'), kills: text('kills'), wave: text('wave'),
            };
          }, { selector: canvasSelector });
          performanceMetrics = await page.evaluate(async () => {
            const started = performance.now();
            let frameCount = 0;
            await new Promise(resolve => {
              const sample = now => {
                frameCount += 1;
                if (now - started >= 1000) resolve();
                else requestAnimationFrame(sample);
              };
              requestAnimationFrame(sample);
            });
            const elapsedMs = performance.now() - started;
            const memory = performance.memory ?? null;
            return {
              sampleDurationMs: Math.round(elapsedMs),
              frameCount,
              framesPerSecond: Math.round(frameCount * 1000 / elapsedMs),
              documentVisibility: document.visibilityState,
              jsHeapUsedBytes: Number.isFinite(memory?.usedJSHeapSize) ? memory.usedJSHeapSize : null,
              jsHeapLimitBytes: Number.isFinite(memory?.jsHeapSizeLimit) ? memory.jsHeapSizeLimit : null,
            };
          });
          if (viewport.isMobile === true && canvas) {
            const beforeTouch = gameplayScenario ? await page.evaluate(() => window.__ASTRA_GAME_TEST__?.snapshot() ?? null) : null;
            await gameCanvas.first().tap({
              position: {
                x: Math.max(1, Math.floor(canvas.clientWidth / 2)),
                y: Math.max(1, Math.floor(canvas.clientHeight / 2)),
              },
              timeout: 5000,
            });
            if (beforeTouch) {
              await page.waitForTimeout(100);
              const afterTouch = await page.evaluate(() => window.__ASTRA_GAME_TEST__.snapshot());
              touchAssertions.push({ key: 'touchPointerControl', expected: 'player position responds', actual: { dx: afterTouch.player.x - beforeTouch.player.x, dy: afterTouch.player.y - beforeTouch.player.y }, passed: Math.abs(afterTouch.player.x - beforeTouch.player.x) > 5 || Math.abs(afterTouch.player.y - beforeTouch.player.y) > 5 });
            }
          } else {
            for (const key of keyboardActions) await page.keyboard.press(key);
          }
          await page.waitForTimeout(350);
          scenarioAssertions = [];
          if (gameplayScenario) {
            scenarioReport = await runGameplayScenario(gameplayScenario, page);
            scenarioAssertions = scenarioReport?.assertions ?? [];
          }
          metrics = await page.evaluate(({ selector }) => {
            const element = document.querySelector(selector);
            const text = id => document.getElementById(id)?.textContent?.trim() ?? null;
            return {
              title: document.title,
              canvasCount: document.querySelectorAll(selector).length,
              canvasWidth: element?.width ?? 0,
              canvasHeight: element?.height ?? 0,
              canvasClientWidth: element ? Math.round(element.getBoundingClientRect().width) : 0,
              canvasClientHeight: element ? Math.round(element.getBoundingClientRect().height) : 0,
              overlayHidden: document.querySelector('#overlay')?.classList.contains('hidden') ?? null,
              score: text('score'),
              lives: text('lives'),
              level: text('level'),
              health: text('health'), stamina: text('stamina'), scrap: text('scrap'), kills: text('kills'), wave: text('wave'),
            };
          }, { selector: canvasSelector });
        } catch (error) {
          navigationError = boundedText(error.message, 1000);
        }

        const runId = randomUUID();
        const screenshotName = 'game-' + runId + '-' + viewport.name + '.png';
        const screenshotPath = path.join(evidence.directory, screenshotName);
        let screenshotSha256 = null;
        let screenshotBytes = 0;
        try {
          const screenshot = await page.screenshot({ fullPage: true, timeout: 10000 });
          await writeFile(screenshotPath, screenshot, { flag: 'wx' });
          screenshotBytes = screenshot.length;
          screenshotSha256 = createHash('sha256').update(screenshot).digest('hex');
        } catch (error) {
          navigationError ||= boundedText('Screenshot failed: ' + error.message, 1000);
        }

        const httpStatus = response?.status() ?? null;
        const gameplayAssertions = expectedHud === null ? [] : Object.entries(expectedHud).map(([key, expected]) => ({
          key, expected, actual: initialHudMetrics?.[key] ?? null, passed: initialHudMetrics?.[key] === expected,
        }));
        const canvasLayoutPassed = metrics?.canvasCount === 1 && metrics?.canvasClientWidth > 0 && metrics?.canvasClientHeight > 0;
        const passed = httpStatus === 200 && gameStarted && canvas?.width > 0 && canvas?.height > 0 && canvasLayoutPassed && performanceMetrics?.frameCount > 0 && performanceMetrics?.documentVisibility === 'visible' &&
          gameplayAssertions.every(assertion => assertion.passed) && scenarioAssertions.every(assertion => assertion.passed) && touchAssertions.every(assertion => assertion.passed) && !navigationError &&
          consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0 &&
          httpErrors.length === 0 && screenshotBytes > 0;
        runs.push({
          viewport: { name: viewport.name, width: viewport.width, height: viewport.height, mobile: viewport.isMobile === true },
          httpStatus,
          gameStarted,
          canvas,
          initialHudMetrics,
          performanceMetrics,
          metrics,
          canvasLayoutPassed,
          gameplayAssertions,
          scenarioAssertions,
          scenarioSteps: scenarioReport?.steps ?? [],
          scenarioEvidence: scenarioReport?.evidence ?? [],
          scenarioDurationMs: scenarioReport?.durationMs ?? 0,
          touchAssertions,
          consoleErrors,
          pageErrors,
          failedRequests,
          httpErrors,
          error: navigationError,
          screenshot: screenshotBytes ? {
            path: path.relative(evidence.root, screenshotPath).split(path.sep).join('/'),
            sizeBytes: screenshotBytes,
            sha256: screenshotSha256,
          } : null,
          passed,
        });
        await context.close();
      }
    } finally {
      await browser.close();
    }
    return {
      engine: this.metadata,
      passed: runs.length === viewports.length && runs.every(run => run.passed),
      browser: { executablePath: browserInfo.executablePath, version: browserVersion },
      target: { origin: target.origin, gamePath: target.gamePath },
      runCount: runs.length,
      passedRuns: runs.filter(run => run.passed).length,
      failedRuns: runs.filter(run => !run.passed).length,
      durationMs: Date.now() - startedAt,
      evidenceDirectory: path.relative(evidence.root, evidence.directory).split(path.sep).join('/'),
      runs,
    };
  }
}




