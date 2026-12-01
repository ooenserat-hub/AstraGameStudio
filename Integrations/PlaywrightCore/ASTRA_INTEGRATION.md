# AstraGameStudio Integration: Microsoft Playwright Core

## Provenance

- Repository: https://github.com/microsoft/playwright
- Source tag: v1.65.1
- Source commit: bbd948344ea9a60bf1e6f125c02ca99b2b51593b
- License: Apache-2.0
- Runtime package: playwright-core 1.65.1
- Package integrity and SHA-256: recorded in astra-integration.json
- Imported runtime: ten official npm distribution files, 6.67 MiB.
- Excluded: test runner, CLI/recorder, bundled browsers, trace viewer, HTML reporter, browser installation scripts.

The official Playwright core library provides the browser automation protocol and high-level page/locator/input APIs. Astra uses its core runtime only; it does not install another browser. The BLADE workstation already has Microsoft Edge installed, and the engine was tested against Edge 158.0.4370.45. The package's bundled Chromium target is 159.0.8154.6, so using an externally installed Edge is a validated local configuration, not a guarantee for every browser version.

## Capability classification

NEW CAPABILITY: repeatable browser-based playable-game validation with deterministic gameplay scenarios.

The existing Scene Studio browser E2E uses direct Chrome DevTools Protocol for editor workflow regression. This integration adds a reusable game-focused browser engine with locator-based interaction, keyboard/touch input, viewport emulation, console/page error capture, failed request and HTTP status capture, and screenshot evidence. It does not duplicate the Scene Studio E2E or replace it.

## Astra-native connection

- Vendored runtime: Integrations/PlaywrightCore/package/
- Astra engine: Platform/Engines/browser-game-test-engine.mjs
- Task type: playable-game-smoke-test
- API task lifecycle: POST /api/v1/tasks, then POST /api/v1/tasks/:id/execute
- Current registered game: starfall, served at /game/

The GameTestProfileRegistry maps a registered game ID to a fixed route, selectors, initial HUD contract, and an allow-listed deterministic scenario. Unknown IDs fail before browser launch. The current built-in profile is Starfall. The engine runs desktop (1280x800) and touch/mobile (390x844) checks, starts the game, sends keyboard/touch interactions, verifies exactly one visible canvas and its CSS/backing dimensions, and asserts the initial HUD contract (score=0, lives=3, level=1, start overlay hidden) using a pre-interaction snapshot. The Starfall combat scenario then verifies keyboard movement, a fired shot scoring +10, three collisions exhausting lives, Game Over overlay, and a real Start-button restart/reset. A collision matrix checks 26px near miss, 25px exact edge contact, and 20px overlap. Mobile also verifies pointer/touch movement. A bounded one-second requestAnimationFrame sample reports FPS/frame count, visibility state, and optional Chromium JS heap readings; these are observational telemetry, not a calibrated performance budget. It captures browser errors/network failures and saves PNG evidence with SHA-256 under the selected project at .astra/quality/browser/.

The task result carries a PASSED/FAILED quality gate. A failed test directs the orchestration flow to block delivery and inspect the evidence.

## Security and operating limits

- Targets must use localhost, 127.0.0.1, or IPv6 loopback.
- No remote URL, paid service, external API, or browser download is required.
- Selectors are restricted to simple IDs or canvas.
- Keyboard actions use a bounded allow-list.
- Screenshot evidence is written inside the selected project directory after path and symlink checks.
- Browser execution is headless and isolated per viewport.

## Validation evidence

- Local Edge launch and Playwright runtime load: passed.
- Starfall desktop viewport: passed.
- Starfall touch/mobile viewport: passed.
- Game start interaction, canvas layout, initial HUD values and hidden start overlay: passed on both viewports.
- Deterministic gameplay scenario (movement, firing/scoring, collision/life loss, Game Over, restart, near miss, exact boundary, overlap): passed on desktop and mobile.
- Mobile pointer/touch movement: passed.
- Three consecutive API gameplay stability runs: 3/3 passed.
- Screenshot creation and SHA-256 evidence checks: passed.
- Browser console errors, page errors, failed requests, and HTTP errors: zero in the test run.
- API Task Engine lifecycle and AgentRun persistence: passed.
- Security tests reject remote targets, path traversal, and unsupported keyboard input.

## Status

Source inspected: yes. License and notices retained: yes. Runtime vendored and pinned: yes. Astra engine and Task Engine connected: yes. Desktop/mobile deterministic gameplay assertions tested: yes. Starfall movement, firing/scoring, collision/life loss, game-over and restart tested: yes. Registry and profile validation are implemented; additional game profile definitions/scenarios, broad physics coverage, balance/playtesting, long-session stability, and calibrated performance budgets remain pending.
