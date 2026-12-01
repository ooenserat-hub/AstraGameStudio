import { hasGameplayScenario } from './gameplay-scenario-registry.mjs';
const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const SAFE_ROUTE = /^\/(?:[a-z0-9][a-z0-9-]*)+\/$/;
const SAFE_SELECTOR = /^#[a-zA-Z0-9_-]+$/;
const HUD_KEYS = new Set(['score', 'lives', 'level', 'overlayHidden', 'health', 'stamina', 'scrap', 'kills', 'wave']);
const SCENARIOS = new Set([null, 'starfall-combat', 'coin-catcher-gameplay', 'afterfall-survival']);

function fail(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function validateProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) fail('Game test profile must be an object');
  if (typeof profile.id !== 'string' || !SAFE_ID.test(profile.id)) fail('Game test profile id is invalid');
  if (typeof profile.gamePath !== 'string' || !SAFE_ROUTE.test(profile.gamePath)) fail('Game test profile route is invalid');
  if (profile.startSelector !== null && (typeof profile.startSelector !== 'string' || !SAFE_SELECTOR.test(profile.startSelector))) fail('Game test profile start selector is invalid');
  if (typeof profile.canvasSelector !== 'string' || !(SAFE_SELECTOR.test(profile.canvasSelector) || profile.canvasSelector === 'canvas')) fail('Game test profile canvas selector is invalid');
  if (!profile.expectedHud || typeof profile.expectedHud !== 'object' || Array.isArray(profile.expectedHud) ||
      Object.keys(profile.expectedHud).length === 0 ||
      Object.keys(profile.expectedHud).some(key => !HUD_KEYS.has(key)) ||
      Object.values(profile.expectedHud).some(value => typeof value !== 'string' && typeof value !== 'boolean')) fail('Game test profile HUD contract is invalid');
  if (!hasGameplayScenario(profile.gameplayScenario ?? null)) fail('Game test profile scenario is not registered');
  return Object.freeze({
    id: profile.id,
    gamePath: profile.gamePath,
    startSelector: profile.startSelector ?? null,
    canvasSelector: profile.canvasSelector,
    expectedHud: Object.freeze({ ...profile.expectedHud }),
    gameplayScenario: profile.gameplayScenario ?? null,
  });
}

export class GameTestProfileRegistry {
  #profiles;
  constructor(profiles = []) {
    if (!Array.isArray(profiles) || profiles.length > 100) fail('Game test profiles must be a bounded array');
    this.#profiles = new Map();
    for (const definition of profiles) this.register(definition);
  }
  register(definition) {
    if (this.#profiles.size >= 100) fail('Game test profile registry capacity reached');
    const profile = validateProfile(definition);
    if (this.#profiles.has(profile.id)) fail(`Duplicate game test profile: ${profile.id}`);
    this.#profiles.set(profile.id, profile);
    return structuredClone(profile);
  }
  get(id) {
    const profile = this.#profiles.get(id);
    return profile ? structuredClone(profile) : null;
  }
  list() {
    return [...this.#profiles.values()].map(profile => structuredClone(profile));
  }
}

export const gameTestProfileRegistry = new GameTestProfileRegistry([
  {
    id: 'starfall',
    gamePath: '/game/',
    startSelector: '#start',
    canvasSelector: '#game',
    expectedHud: { score: '0', lives: '3', level: '1', overlayHidden: true },
    gameplayScenario: 'starfall-combat',
  },
  {
    id: 'coin-catcher',
    gamePath: '/coin-catcher/',
    startSelector: '#start',
    canvasSelector: '#game',
    expectedHud: { score: '0', lives: '3', level: '1', overlayHidden: true },
    gameplayScenario: 'coin-catcher-gameplay',
  },
  {
    id: 'afterfall',
    gamePath: '/afterfall/',
    startSelector: '#start',
    canvasSelector: '#world',
    expectedHud: { health: '100', stamina: '100', scrap: '0', kills: '0', wave: '1' },
    gameplayScenario: 'afterfall-survival',
  },]);




