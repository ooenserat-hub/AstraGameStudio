(() => {
  'use strict';

  const STORAGE_KEY = 'astra.afterfall.progress';
  const VERSION = 1;
  const LIMITS = Object.freeze({
    runs: 10000000,
    kills: 100000000,
    scrap: 100000000,
    score: 1000000000,
    wave: 1000000,
    seconds: 100000000,
    victories: 10000000,
  });

  const emptyProgress = () => ({
    version: VERSION,
    runs: 0,
    victories: 0,
    totalKills: 0,
    totalScrap: 0,
    totalScore: 0,
    totalSurvivalSeconds: 0,
    bestScore: 0,
    bestWave: 1,
    longestSurvivalSeconds: 0,
  });

  function boundedInteger(value, fallback, maximum) {
    if (!Number.isFinite(value)) return fallback;
    return Math.max(0, Math.min(maximum, Math.floor(value)));
  }

  function normalizeProgress(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyProgress();

    // Version 0 stored only the original score/wave/run counters.
    const source = value.version === 0
      ? { ...value, version: VERSION, totalKills: value.totalKills ?? value.kills ?? 0 }
      : value;
    if (source.version !== VERSION) return emptyProgress();

    const defaults = emptyProgress();
    return {
      version: VERSION,
      runs: boundedInteger(source.runs, defaults.runs, LIMITS.runs),
      victories: boundedInteger(source.victories, defaults.victories, LIMITS.victories),
      totalKills: boundedInteger(source.totalKills, defaults.totalKills, LIMITS.kills),
      totalScrap: boundedInteger(source.totalScrap, defaults.totalScrap, LIMITS.scrap),
      totalScore: boundedInteger(source.totalScore, defaults.totalScore, LIMITS.score),
      totalSurvivalSeconds: boundedInteger(source.totalSurvivalSeconds, defaults.totalSurvivalSeconds, LIMITS.seconds),
      bestScore: boundedInteger(source.bestScore, defaults.bestScore, LIMITS.score),
      bestWave: Math.max(1, boundedInteger(source.bestWave, defaults.bestWave, LIMITS.wave)),
      longestSurvivalSeconds: boundedInteger(source.longestSurvivalSeconds, defaults.longestSurvivalSeconds, LIMITS.seconds),
    };
  }

  function createProgressStore(storage) {
    let current = emptyProgress();
    let persistent = false;

    try {
      const target = storage ?? window.localStorage;
      storage = target;
      const saved = target.getItem(STORAGE_KEY);
      if (saved !== null) current = normalizeProgress(JSON.parse(saved));
      persistent = true;
      storage = target;
    } catch {
      // Storage can be disabled, unavailable, or contain malformed JSON.
      persistent = false;
    }

    function snapshot() {
      return Object.freeze({ ...current, persistent });
    }

    function persist() {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(current));
        persistent = true;
      } catch {
        persistent = false;
      }
      return snapshot();
    }

    return Object.freeze({
      get: snapshot,
      recordRun(result = {}) {
        const run = {
          score: boundedInteger(result.score, 0, LIMITS.score),
          kills: boundedInteger(result.kills, 0, LIMITS.kills),
          scrap: boundedInteger(result.scrap, 0, LIMITS.scrap),
          wave: Math.max(1, boundedInteger(result.wave, 1, LIMITS.wave)),
          seconds: boundedInteger(result.seconds, 0, LIMITS.seconds),
          won: result.won === true,
        };
        current = normalizeProgress({
          ...current,
          runs: current.runs + 1,
          victories: current.victories + (run.won ? 1 : 0),
          totalKills: current.totalKills + run.kills,
          totalScrap: current.totalScrap + run.scrap,
          totalScore: current.totalScore + run.score,
          totalSurvivalSeconds: current.totalSurvivalSeconds + run.seconds,
          bestScore: Math.max(current.bestScore, run.score),
          bestWave: Math.max(current.bestWave, run.wave),
          longestSurvivalSeconds: Math.max(current.longestSurvivalSeconds, run.seconds),
        });
        return persist();
      },
      reset() {
        current = emptyProgress();
        return persist();
      },
    });
  }

  window.AfterfallProgress = Object.freeze({ STORAGE_KEY, VERSION, createProgressStore });
})();
