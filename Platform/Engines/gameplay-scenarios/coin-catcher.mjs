/** Coin Catcher deterministic gameplay regression scenario using the shared SDK. */
export async function runCoinCatcherScenario(ctx) {
  const { page } = ctx;
  const snapshot = () => page.evaluate(() => window.__ASTRA_GAME_TEST__?.snapshot() ?? null);
  const available = await ctx.step('verify-coin-test-contract', () => page.evaluate(() => Boolean(window.__ASTRA_GAME_TEST__)));
  if (!available) throw new Error('Coin Catcher deterministic test controls are unavailable');
  await ctx.step('reset-game-state', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.reset()));
  const initial = await ctx.step('capture-initial-state', snapshot);
  await ctx.keyDown('move-basket-right', 'ArrowRight');
  await ctx.wait('allow-basket-movement', 150);
  await ctx.keyUp('stop-basket', 'ArrowRight');
  const moved = await ctx.step('capture-moved-state', snapshot);
  ctx.assertGreaterThan('keyboardMovement', moved.player.x, initial.player.x + 5);
  await ctx.step('spawn-coin-on-basket', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnCoinAtPlayer()));
  await ctx.wait('allow-coin-collection', 80);
  const collected = await ctx.step('capture-collection-state', snapshot);
  ctx.assertEqual('coinCollectionScore', 10, collected.score);
  ctx.assertEqual('coinCollectionRemovesCoin', 0, collected.coinCount);
  for (let coin = 0; coin < 4; coin += 1) {
    await ctx.step(`spawn-level-coin-${coin + 1}`, () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnCoinAtPlayer()));
    await ctx.wait(`collect-level-coin-${coin + 1}`, 80);
  }
  const leveled = await ctx.step('capture-level-progression', snapshot);
  ctx.assertEqual('scoreAfterFiveCoins', 50, leveled.score);
  ctx.assertEqual('levelProgressionAtFiftyPoints', 2, leveled.level);
  await ctx.step('spawn-hazard-on-basket', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnHazardAtPlayer()));
  await ctx.wait('allow-hazard-collision', 80);
  const hit = await ctx.step('capture-hazard-state', snapshot);
  ctx.assertEqual('hazardCostsOneLife', 2, hit.lives);
  ctx.assertTrue('gameRemainsActiveAfterOneHit', hit.active);
  ctx.evidence('coin-catcher-gameplay', { initialX: initial.player.x, movedX: moved.player.x, scoreAfterCoin: collected.score, scoreAfterFiveCoins: leveled.score, level: leveled.level, livesAfterHazard: hit.lives });
}





