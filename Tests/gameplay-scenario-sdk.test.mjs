import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameplayScenarioContext } from '../Platform/Engines/gameplay-scenario-sdk.mjs';

function fakePage() {
  return {
    evaluate: async () => true,
    waitForTimeout: async () => {},
    keyboard: { down: async () => {}, up: async () => {}, press: async () => {} },
    close: async () => {},
  };
}

test('Gameplay Scenario SDK records bounded steps, assertions and evidence', async () => {
  const context = createGameplayScenarioContext(fakePage(), { scenarioId: 'sample-scenario' });
  const value = await context.step('read-state', async () => ({ score: 10 }));
  assert.deepEqual(value, { score: 10 });
  context.assert({ key: 'score-is-ten', expected: 10, actual: value.score, passed: value.score === 10 });
  context.evidence('score-snapshot', value);
  const report = context.finish();
  assert.equal(report.scenarioId, 'sample-scenario');
  assert.equal(report.steps.length, 1);
  assert.equal(report.steps[0].status, 'passed');
  assert.equal(report.assertions[0].passed, true);
  assert.deepEqual(report.evidence[0].value, { score: 10 });
  assert.ok(report.durationMs >= 0);
  assert.throws(() => context.assert({ key: 'late', expected: true, actual: true, passed: true }), /finalized/);
});

test('Gameplay Scenario SDK enforces keyboard, identifier, timeout and evidence bounds', async () => {
  const context = createGameplayScenarioContext(fakePage(), { scenarioId: 'safe-id', defaultTimeoutMs: 20 });
  assert.throws(() => context.keyPress('bad-key', 'F12'), /Unsupported gameplay keyboard key/);
  await assert.rejects(() => context.step('bad name', async () => {}), /safe identifier/);
  await assert.rejects(() => context.step('too-long', async () => {}, 30001), /timeout/);
  assert.throws(() => context.evidence('too-large', 'x'.repeat(1001)), /1000 serialized characters/);
  assert.throws(() => createGameplayScenarioContext(fakePage(), { scenarioId: 'bad id' }), /safe identifier/);
});

test('Gameplay Scenario SDK marks timed-out steps as failed', async () => {
  const page = fakePage();
  let closed = false;
  page.close = async () => { closed = true; };
  const context = createGameplayScenarioContext(page, { scenarioId: 'timeout-case', defaultTimeoutMs: 10 });
  await assert.rejects(() => context.step('slow-action', () => new Promise(resolve => setTimeout(resolve, 50)), 10), /timed out/);
  const report = context.finish();
  assert.equal(report.steps[0].status, 'failed');
  assert.equal(closed, true);
  assert.match(report.steps[0].error, /timed out/);
});



test('Gameplay Scenario SDK computes equality, truth and numeric comparison results', () => {
  const context = createGameplayScenarioContext(fakePage(), { scenarioId: 'assertion-primitives' });
  context.assertEqual('objects-match', { a: 1 }, { a: 1 });
  context.assertTrue('condition-is-true', true);
  context.assertGreaterThan('value-exceeds-threshold', 7, 5);
  context.assertGreaterThan('value-does-not-exceed-threshold', 5, 7);
  assert.throws(() => context.assertGreaterThan('reject-nan', Number.NaN, 1), /finite numbers/);
  const report = context.finish();
  assert.deepEqual(report.assertions.map(item => item.passed), [true, true, true, false]);
});
