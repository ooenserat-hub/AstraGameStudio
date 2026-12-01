/** Deterministic Starfall combat regression scenario, expressed through the Gameplay Scenario SDK. */
export async function runStarfallCombatScenario(ctx) {
  const { page } = ctx;
  const snapshot = () => page.evaluate(() => window.__ASTRA_GAME_TEST__.snapshot());
  const reset = () => page.evaluate(() => window.__ASTRA_GAME_TEST__.resetCombat());
  const testApiAvailable = await ctx.step('check-test-controls', () => page.evaluate(() => Boolean(window.__ASTRA_GAME_TEST__)));
  if (!testApiAvailable) throw new Error('Starfall deterministic test controls are unavailable');

  await ctx.step('reset-initial-combat', reset);
  const initial = await ctx.step('capture-initial-player-state', snapshot);
  await ctx.keyDown('move-player-right', 'ArrowRight');
  await ctx.wait('allow-player-movement', 120);
  await ctx.keyUp('stop-player-movement', 'ArrowRight');
  const moved = await ctx.step('capture-moved-player-state', snapshot);
  ctx.assertGreaterThan('keyboardMovement', moved.player.x, initial.player.x + 5);

  await ctx.step('spawn-target-in-fire-lane', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnTargetInFireLane()));
  await ctx.keyDown('begin-firing', 'Space');
  await ctx.wait('allow-projectile-flight', 90);
  await ctx.keyUp('stop-firing', 'Space');
  await ctx.wait('settle-score-state', 100);
  const scored = await ctx.step('capture-score-state', snapshot);
  ctx.assertEqual('firingAndScoring', 10, scored.score);

  for (let hit = 0; hit < 3; hit += 1) {
    await ctx.step(`spawn-player-collision-${hit + 1}`, () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnCollisionAtPlayer()));
    await ctx.wait(`settle-collision-${hit + 1}`, 60);
  }
  const gameOver = await ctx.step('capture-game-over-state', () => page.evaluate(() => ({
    ...window.__ASTRA_GAME_TEST__.snapshot(),
    overlayVisible: !document.querySelector('#overlay').classList.contains('hidden'),
  })));
  ctx.assertEqual('collisionAndLifeLoss', 0, gameOver.lives);
  ctx.assertTrue('gameOverOverlay', gameOver.active === false && gameOver.overlayVisible === true);

  if (gameOver.overlayVisible) {
    await ctx.step('activate-real-restart-button', () => page.locator('#start').click({ timeout: 5000 }));
    await ctx.wait('settle-restarted-game', 80);
  }
  const restarted = await ctx.step('capture-restarted-state', snapshot);
  ctx.assertEqual('restartReset', { score: 0, lives: 3, level: 1, active: true, overlayHidden: true }, { score: restarted.score, lives: restarted.lives, level: restarted.level, active: restarted.active, overlayHidden: restarted.overlayHidden });

  await ctx.step('reset-collision-boundary-test', reset);
  await ctx.step('spawn-near-miss-at-26px', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnCollisionAtOffset(26)));
  await ctx.wait('settle-near-miss', 80);
  const nearMiss = await ctx.step('capture-near-miss-state', snapshot);
  ctx.assertEqual('collisionNearMiss', 3, nearMiss.lives);

  await ctx.step('spawn-edge-contact-at-25px', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnCollisionAtOffset(25)));
  await ctx.wait('settle-edge-contact', 80);
  const edgeContact = await ctx.step('capture-edge-contact-state', snapshot);
  ctx.assertEqual('collisionExactBoundary', 3, edgeContact.lives);

  await ctx.step('spawn-overlap-at-20px', () => page.evaluate(() => window.__ASTRA_GAME_TEST__.spawnCollisionAtOffset(20)));
  await ctx.step('wait-for-overlap-life-loss', () => page.waitForFunction(() => window.__ASTRA_GAME_TEST__.snapshot().lives === 2, null, { timeout: 1500 }));
  const overlap = await ctx.step('capture-overlap-state', snapshot);
  ctx.assertEqual('collisionOverlap', 2, overlap.lives);

  ctx.evidence('collision-boundary-matrix', {
    nearMiss: { distancePx: 26, lives: nearMiss.lives },
    exactBoundary: { distancePx: 25, lives: edgeContact.lives },
    overlap: { distancePx: 20, lives: overlap.lives },
  });
}

