import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const source = await readFile(new URL('../Games/Afterfall/save-system.js', import.meta.url), 'utf8');
function createStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values,
  };
}
function loadStore(storage) {
  const window = { localStorage: storage };
  vm.runInNewContext(source, { window, Number, Math, JSON, Object });
  return window.AfterfallProgress.createProgressStore();
}

test('new profile starts with safe zeroed progression', () => {
  const store = loadStore(createStorage());
  assert.deepEqual({ ...store.get(), persistent: undefined }, {
    version: 1, runs: 0, victories: 0, totalKills: 0, totalScrap: 0,
    totalScore: 0, totalSurvivalSeconds: 0, bestScore: 0, bestWave: 1,
    longestSurvivalSeconds: 0, persistent: undefined,
  });
});

test('completed runs accumulate totals and preserve best records across reloads', () => {
  const storage = createStorage();
  const first = loadStore(storage);
  const saved = first.recordRun({ score: 120, kills: 6, scrap: 9, wave: 4, seconds: 82, won: true });
  assert.equal(saved.runs, 1);
  assert.equal(saved.victories, 1);
  assert.equal(saved.bestWave, 4);
  assert.equal(saved.persistent, true);

  const reloaded = loadStore(storage);
  const second = reloaded.recordRun({ score: 40, kills: 2, scrap: 3, wave: 2, seconds: 20 });
  assert.equal(second.runs, 2);
  assert.equal(second.victories, 1);
  assert.equal(second.totalKills, 8);
  assert.equal(second.totalScrap, 12);
  assert.equal(second.totalScore, 160);
  assert.equal(second.bestScore, 120);
  assert.equal(second.bestWave, 4);
  assert.equal(second.longestSurvivalSeconds, 82);
});

test('corrupt, unsupported and out-of-range saves are normalized safely', () => {
  const storage = createStorage({
    'astra.afterfall.progress': JSON.stringify({
      version: 1, runs: -20, victories: 999999999999, totalKills: 'bad',
      totalScrap: 5.8, bestWave: 0, bestScore: 999999999999,
    }),
  });
  const profile = loadStore(storage).get();
  assert.equal(profile.runs, 0);
  assert.equal(profile.victories, 10000000);
  assert.equal(profile.totalKills, 0);
  assert.equal(profile.totalScrap, 5);
  assert.equal(profile.bestWave, 1);
  assert.equal(profile.bestScore, 1000000000);
});

test('malformed JSON and blocked storage never crash gameplay', () => {
  const malformed = createStorage({ 'astra.afterfall.progress': '{' });
  const recovered = loadStore(malformed);
  assert.equal(recovered.get().persistent, false);
  assert.equal(recovered.recordRun({ score: 7 }).persistent, true);
  assert.equal(JSON.parse(malformed.values.get('astra.afterfall.progress')).bestScore, 7);

  const blocked = {
    getItem() { throw new Error('storage denied'); },
    setItem() { throw new Error('quota exceeded'); },
  };
  const store = loadStore(blocked);
  const result = store.recordRun({ score: 10, wave: 2 });
  assert.equal(result.runs, 1);
  assert.equal(result.persistent, false);
});

test('version zero profiles migrate and reset clears only Afterfall progression', () => {
  const storage = createStorage({
    'astra.afterfall.progress': JSON.stringify({ version: 0, runs: 2, kills: 7, bestWave: 3 }),
  });
  const store = loadStore(storage);
  assert.equal(store.get().totalKills, 7);
  assert.equal(store.get().version, 1);
  assert.equal(store.reset().runs, 0);
  assert.equal(JSON.parse(storage.values.get('astra.afterfall.progress')).version, 1);
});
