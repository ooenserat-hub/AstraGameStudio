import { isDeepStrictEqual } from 'node:util';

export const GAMEPLAY_SCENARIO_SDK_VERSION = '1.0.0';

const SAFE_NAME = /^[a-zA-Z][a-zA-Z0-9._-]{0,63}$/;
const ALLOWED_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'a', 'd', 'w', 's']);
const MAX_STEPS = 100;
const MAX_ASSERTIONS = 100;
const MAX_EVIDENCE = 50;
const MAX_TIMEOUT_MS = 30000;
const MAX_EVIDENCE_TEXT = 1000;

function validateName(value, label) {
  if (typeof value !== 'string' || !SAFE_NAME.test(value)) {
    throw new TypeError(`${label} must be a safe identifier`);
  }
  return value;
}

function boundedJson(value) {
  let serialized;
  try { serialized = JSON.stringify(value); }
  catch { throw new TypeError('Scenario evidence must be JSON-serializable'); }
  if (serialized === undefined || serialized.length > MAX_EVIDENCE_TEXT) {
    throw new RangeError('Scenario evidence must be defined and no larger than 1000 serialized characters');
  }
  return JSON.parse(serialized);
}

export function createGameplayScenarioContext(page, { scenarioId, defaultTimeoutMs = 5000 } = {}) {
  validateName(scenarioId, 'Scenario ID');
  if (!page || typeof page.evaluate !== 'function' || typeof page.waitForTimeout !== 'function' ||
      typeof page.keyboard?.down !== 'function' || typeof page.keyboard?.up !== 'function' ||
      typeof page.keyboard?.press !== 'function') {
    throw new TypeError('A valid Playwright page is required for gameplay scenarios');
  }
  if (!Number.isInteger(defaultTimeoutMs) || defaultTimeoutMs < 1 || defaultTimeoutMs > MAX_TIMEOUT_MS) {
    throw new RangeError('Scenario default timeout must be between 1 and 30000ms');
  }
  const startedAt = Date.now();
  const steps = [];
  const assertions = [];
  const evidence = [];
  let closed = false;

  async function step(name, operation, timeoutMs = defaultTimeoutMs) {
    validateName(name, 'Step name');
    if (closed) throw new Error('Gameplay scenario context is already finalized');
    if (steps.length >= MAX_STEPS) throw new RangeError('Gameplay scenario exceeded the 100-step limit');
    if (typeof operation !== 'function') throw new TypeError('Scenario step operation must be a function');
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
      throw new RangeError('Scenario step timeout must be between 1 and 30000ms');
    }
    const started = Date.now();
    const entry = { name, status: 'running', durationMs: 0, error: null };
    steps.push(entry);
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(`Scenario step timed out: ${name}`), { code: 'SCENARIO_STEP_TIMEOUT' })), timeoutMs);
      });
      const result = await Promise.race([Promise.resolve().then(operation), timeout]);
      entry.status = 'passed';
      return result;
    } catch (error) {
      entry.status = 'failed';
      entry.error = String(error?.message ?? error).slice(0, 500);
      if (error?.code === 'SCENARIO_STEP_TIMEOUT' && typeof page.close === 'function') {
        try { await page.close(); } catch { /* Best-effort close after a timed-out action. */ }
      }
      throw error;
    } finally {
      clearTimeout(timer);
      entry.durationMs = Date.now() - started;
    }
  }

  function assert({ key, expected, actual, passed }) {
    validateName(key, 'Assertion key');
    if (closed) throw new Error('Gameplay scenario context is already finalized');
    if (assertions.length >= MAX_ASSERTIONS) throw new RangeError('Gameplay scenario exceeded the 100-assertion limit');
    if (typeof passed !== 'boolean') throw new TypeError('Assertion result must be boolean');
    const entry = { key, expected: boundedJson(expected), actual: boundedJson(actual), passed };
    assertions.push(entry);
    return entry;
  }

  function attachEvidence(name, value) {
    validateName(name, 'Evidence name');
    if (closed) throw new Error('Gameplay scenario context is already finalized');
    if (evidence.length >= MAX_EVIDENCE) throw new RangeError('Gameplay scenario exceeded the 50-evidence-item limit');
    evidence.push({ name, value: boundedJson(value) });
  }

  const api = {
    page,
    step,
    assert,
    assertEqual: (key, expected, actual) => assert({ key, expected, actual, passed: isDeepStrictEqual(expected, actual) }),
    assertTrue: (key, actual) => assert({ key, expected: true, actual, passed: actual === true }),
    assertGreaterThan: (key, actual, threshold) => {
      if (!Number.isFinite(actual) || !Number.isFinite(threshold)) throw new TypeError('Greater-than assertions require finite numbers');
      return assert({ key, expected: { greaterThan: threshold }, actual, passed: actual > threshold });
    },
    evidence: attachEvidence,
    wait: (name, durationMs) => {
      if (!Number.isInteger(durationMs) || durationMs < 0 || durationMs > MAX_TIMEOUT_MS) {
        throw new RangeError('Wait duration must be between 0 and 30000ms');
      }
      return step(name, () => page.waitForTimeout(durationMs), Math.min(MAX_TIMEOUT_MS, Math.max(defaultTimeoutMs, durationMs + 100)));
    },
    keyDown: (name, key) => {
      if (!ALLOWED_KEYS.has(key)) throw new TypeError('Unsupported gameplay keyboard key');
      return step(name, () => page.keyboard.down(key));
    },
    keyUp: (name, key) => {
      if (!ALLOWED_KEYS.has(key)) throw new TypeError('Unsupported gameplay keyboard key');
      return step(name, () => page.keyboard.up(key));
    },
    keyPress: (name, key) => {
      if (!ALLOWED_KEYS.has(key)) throw new TypeError('Unsupported gameplay keyboard key');
      return step(name, () => page.keyboard.press(key));
    },
    finish() {
      if (closed) throw new Error('Gameplay scenario context was already finalized');
      closed = true;
      return {
        scenarioId,
        durationMs: Date.now() - startedAt,
        steps: structuredClone(steps),
        assertions: structuredClone(assertions),
        evidence: structuredClone(evidence),
      };
    },
  };
  return Object.freeze(api);
}





