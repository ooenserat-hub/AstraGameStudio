import { runStarfallCombatScenario } from './gameplay-scenarios/starfall-combat.mjs';
import { runCoinCatcherScenario } from './gameplay-scenarios/coin-catcher.mjs';
import { runAfterfallSurvivalScenario } from './gameplay-scenarios/afterfall-survival.mjs';
import { createGameplayScenarioContext } from './gameplay-scenario-sdk.mjs';

// Trusted in-process handlers only. No user-supplied code or dynamic module loading.
const SCENARIOS = new Map([['starfall-combat', runStarfallCombatScenario], ['coin-catcher-gameplay', runCoinCatcherScenario], ['afterfall-survival', runAfterfallSurvivalScenario]]);

export function hasGameplayScenario(id) {
  return id === null || id === undefined || (typeof id === 'string' && SCENARIOS.has(id));
}

export async function runGameplayScenario(id, page, options = {}) {
  if (id === null || id === undefined) return null;
  if (typeof id !== 'string' || !SCENARIOS.has(id)) {
    throw Object.assign(new Error('Unsupported deterministic gameplay scenario'), { status: 400 });
  }
  const context = createGameplayScenarioContext(page, { ...options, scenarioId: id });
  await SCENARIOS.get(id)(context);
  const report = context.finish();
  if (!Array.isArray(report.assertions) || report.assertions.some(item => !item || typeof item.key !== 'string' || typeof item.passed !== 'boolean')) {
    throw new Error('Gameplay scenario returned an invalid assertion report');
  }
  if (!Array.isArray(report.steps) || report.steps.some(item => !['passed', 'failed'].includes(item.status))) {
    throw new Error('Gameplay scenario returned an invalid step report');
  }
  return report;
}

export function listGameplayScenarios() { return [...SCENARIOS.keys()]; }


