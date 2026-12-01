/** Deterministic survival-loop regression for Afterfall. */
export async function runAfterfallSurvivalScenario(ctx) {
  const { page } = ctx;
  const snapshot = () => page.evaluate(() => window.__ASTRA_GAME_TEST__?.snapshot() ?? null);
  const available = await ctx.step('verify-afterfall-test-contract', () => page.evaluate(() => Boolean(window.__ASTRA_GAME_TEST__)));
  if (!available) throw new Error('Afterfall deterministic controls are unavailable');
  await ctx.step('reset-survival-session', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.reset()));
  const initial = await ctx.step('capture-spawn-state', snapshot);
  ctx.assertEqual('initialHealth', 100, initial.health);
  ctx.assertEqual('initialWave', 1, initial.wave);
  await ctx.keyDown('move-survivor-east', 'ArrowRight');
  await ctx.wait('allow-survivor-movement', 180);
  await ctx.keyUp('stop-survivor', 'ArrowRight');
  const moved = await ctx.step('capture-movement', snapshot);
  ctx.assertGreaterThan('keyboardMovement', moved.player.x, initial.player.x + 8);
  await ctx.step('spawn-scrap-at-player', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnLootAtPlayer()));
  await ctx.wait('collect-scrap', 80);
  const scavenged = await ctx.step('capture-scavenged-resource', snapshot);
  ctx.assertEqual('scrapPickup', 1, scavenged.scrap);
  await ctx.step('spawn-infected-in-front', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnEnemyInFront()));
  await ctx.keyDown('start-melee-strike', 'Space');
  await ctx.wait('resolve-melee-strike', 90);
  await ctx.keyUp('release-melee-strike', 'Space');
  const combat = await ctx.step('capture-combat-result', snapshot);
  ctx.assertEqual('infectedEliminated', 1, combat.kills);
  ctx.assertEqual('combatScoreAfterScrapAndKill', 25, combat.score);
  await ctx.step('spawn-infected-contact', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnEnemyAtPlayer()));
  await ctx.step('wait-for-contact-damage', () => page.waitForFunction(() => window.__ASTRA_GAME_TEST__.snapshot().health === 88, null, { timeout: 1500 }));
  const damaged = await ctx.step('capture-damage-result', snapshot);
  ctx.assertEqual('contactDamage', 88, damaged.health);
  ctx.assertTrue('sessionSurvivesSingleHit', damaged.active);
  await ctx.step('record-completed-run', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.finishRun(true)));
  const career = await ctx.step('capture-persisted-career', snapshot);
  ctx.assertEqual('careerRunCount', 1, career.progress.runs);
  ctx.assertEqual('careerVictoryCount', 1, career.progress.victories);
  ctx.assertEqual('careerBestWave', career.wave, career.progress.bestWave);
  ctx.assertEqual('careerBestScore', career.score, career.progress.bestScore);
  ctx.assertTrue('careerSaveAvailable', career.progress.persistent);  ctx.evidence('afterfall-survival', { startX: initial.player.x, movedX: moved.player.x, scrap: scavenged.scrap, kills: combat.kills, healthAfterContact: damaged.health, wave: damaged.wave });
}

export const runAfterfallScenario = runAfterfallSurvivalScenario;
