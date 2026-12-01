import test from 'node:test';
import assert from 'node:assert/strict';
import { GameTestProfileRegistry, gameTestProfileRegistry } from '../Platform/Engines/game-test-profile-registry.mjs';

const valid = {
  id: 'sample-game', gamePath: '/sample/', startSelector: '#start', canvasSelector: '#canvas',
  expectedHud: { score: '0', overlayHidden: true }, gameplayScenario: null,
};

test('game test profile registry returns isolated copies of registered profiles', () => {
  const registry = new GameTestProfileRegistry([valid]);
  const first = registry.get('sample-game');
  assert.equal(first.gamePath, '/sample/');
  first.expectedHud.score = 'tampered';
  assert.equal(registry.get('sample-game').expectedHud.score, '0');
  assert.deepEqual(registry.list().map(profile => profile.id), ['sample-game']);
  assert.equal(registry.get('missing'), null);
});

test('game test profile registry registers validated profiles without replacing existing entries', () => {
  const registry = new GameTestProfileRegistry();
  const registered = registry.register(valid);
  assert.equal(registered.id, 'sample-game');
  assert.equal(registry.get('sample-game').gamePath, '/sample/');
  assert.throws(() => registry.register(valid), /Duplicate game test profile/);
});
test('game test profile registry rejects unsafe or ambiguous definitions', () => {
  assert.throws(() => new GameTestProfileRegistry([{ ...valid, gamePath: 'https://example.com/' }]), /route is invalid/);
  assert.throws(() => new GameTestProfileRegistry([{ ...valid, gamePath: '/../private/' }]), /route is invalid/);
  assert.throws(() => new GameTestProfileRegistry([{ ...valid, startSelector: 'body' }]), /start selector is invalid/);
  assert.throws(() => new GameTestProfileRegistry([{ ...valid, canvasSelector: 'canvas, body' }]), /canvas selector is invalid/);
  assert.throws(() => new GameTestProfileRegistry([{ ...valid, expectedHud: { arbitrary: 'value' } }]), /HUD contract is invalid/);
  assert.throws(() => new GameTestProfileRegistry([{ ...valid, gameplayScenario: 'execute-anything' }]), /scenario is not registered/);
  assert.throws(() => new GameTestProfileRegistry([valid, valid]), /Duplicate game test profile/);
  assert.throws(() => new GameTestProfileRegistry(Array.from({ length: 101 }, (_, index) => ({ ...valid, id: `game-${index}` }))), /bounded array/);
});

test('built-in Starfall profile preserves the verified local game contract', () => {
  assert.deepEqual(gameTestProfileRegistry.get('starfall'), {
    id: 'starfall', gamePath: '/game/', startSelector: '#start', canvasSelector: '#game',
    expectedHud: { score: '0', lives: '3', level: '1', overlayHidden: true },
    gameplayScenario: 'starfall-combat',
  });
});

test('built-in Afterfall profile binds the Android-first survival route and gameplay scenario', () => {
  const profile = gameTestProfileRegistry.get('afterfall');
  assert.equal(profile.gamePath, '/afterfall/');
  assert.equal(profile.canvasSelector, '#world');
  assert.deepEqual(profile.expectedHud, { health: '100', stamina: '100', scrap: '0', kills: '0', wave: '1' });
  assert.equal(profile.gameplayScenario, 'afterfall-survival');
});

test('built-in Coin Catcher profile binds its route and SDK scenario', () => {
  assert.deepEqual(gameTestProfileRegistry.get('coin-catcher'), {
    id: 'coin-catcher', gamePath: '/coin-catcher/', startSelector: '#start', canvasSelector: '#game',
    expectedHud: { score: '0', lives: '3', level: '1', overlayHidden: true },
    gameplayScenario: 'coin-catcher-gameplay',
  });
});

