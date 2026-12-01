import test from 'node:test';
import assert from 'node:assert/strict';
import { hasGameplayScenario, listGameplayScenarios, runGameplayScenario } from '../Platform/Engines/gameplay-scenario-registry.mjs';

test('gameplay scenario registry exposes only trusted, statically imported handlers', () => {
  assert.deepEqual(listGameplayScenarios(), ['starfall-combat', 'coin-catcher-gameplay', 'afterfall-survival']);
  assert.equal(hasGameplayScenario(null), true);
  assert.equal(hasGameplayScenario('starfall-combat'), true);
  assert.equal(hasGameplayScenario('afterfall-survival'), true);
  assert.equal(hasGameplayScenario('unregistered'), false);
  assert.equal(hasGameplayScenario({ id: 'starfall-combat' }), false);
});

test('gameplay scenario registry rejects unknown IDs and invalid page objects', async () => {
  await assert.rejects(() => runGameplayScenario('unregistered', {}), /Unsupported deterministic gameplay scenario/);
  await assert.rejects(() => runGameplayScenario('starfall-combat', {}), /valid Playwright page/);
  assert.equal(await runGameplayScenario(null, null), null);
});


