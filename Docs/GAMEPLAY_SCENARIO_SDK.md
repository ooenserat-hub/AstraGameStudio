# Gameplay Scenario SDK 1.0.0

## Purpose

The SDK gives trusted, in-repository gameplay scenarios a consistent execution contract. It is used by the Playwright Browser Game Test Engine and is deliberately not an API for remote callers to submit executable scripts.

## Scenario context

A registered scenario receives a context created by `createGameplayScenarioContext(page, { scenarioId, defaultTimeoutMs })`.

| Method | Contract |
|---|---|
| `step(name, operation, timeoutMs?)` | Runs one named async action, records status/duration/error, and enforces a timeout between 1 and 30000 ms |
| `assert({ key, expected, actual, passed })` | Records an explicit pass/fail assertion with JSON-safe expected and actual values |
| `assertEqual(key, expected, actual)` | Computes deep equality rather than trusting a caller-supplied pass flag |
| `assertTrue(key, actual)` | Passes only when actual is exactly `true` |
| `assertGreaterThan(key, actual, threshold)` | Compares finite numeric values and records the threshold |
| `evidence(name, value)` | Attaches bounded JSON evidence (maximum 1,000 serialized characters per item) |
| `wait(name, durationMs)` | Performs a bounded wait through the Playwright page |
| `keyDown(name, key)` / `keyUp(name, key)` / `keyPress(name, key)` | Performs keyboard actions using a fixed key allowlist |
| `finish()` | Returns the scenario ID, elapsed time, ordered steps, assertions, and evidence |

## Resource limits

- 100 steps per scenario.
- 100 assertions per scenario.
- 50 evidence records per scenario.
- 30 seconds maximum for a step or wait.
- Safe, bounded identifiers for scenario, step, assertion, and evidence names.
- Keyboard input is restricted to the engine's supported movement/fire keys.
- Evidence must be JSON-serializable and is bounded per record.
- A timed-out step marks the run failed and best-effort closes its Playwright page to stop further interaction with a potentially hung game.

## Example

```js
export async function runExampleScenario(ctx) {
  const score = await ctx.step('read-score', () =>
    ctx.page.evaluate(() => Number(document.querySelector('#score').textContent))
  );
  ctx.assert({ key: 'initial-score', expected: 0, actual: score, passed: score === 0 });
  ctx.evidence('initial-state', { score });
}
```

Scenario modules are trusted local code imported statically by `gameplay-scenario-registry.mjs`. The registry rejects unknown IDs. Never add a user-provided `import`, function body, expression, or arbitrary selector to the registry/API boundary.

## Current implementation

`starfall-combat` is the first SDK-backed scenario. It records named actions, eight deterministic gameplay assertions, and a collision-boundary evidence record. The browser engine includes scenario steps, duration, assertions, and evidence in each viewport's test report. Screenshot capture and SHA-256 verification remain owned by the browser engine.

This SDK standardizes the execution/reporting contract; it does not make unrelated games automatically testable. Each new game still needs an explicit profile, a trusted scenario module, and game-specific test hooks or observable UI contracts.

