# Coin Catcher — playable prototype

Coin Catcher is the second independently routed game in AstraGameStudio. It is a responsive Canvas 2D collection game with keyboard and pointer/touch movement, falling coins, hazards, score, lives, level progression, and restart after game over.

## Runtime

- Route: `/coin-catcher/`
- Manifest: `Games/CoinCatcher/game.json`
- Runtime: `Games/CoinCatcher/coin-catcher.js`
- Styles: `Games/CoinCatcher/coin-catcher.css`
- Local API catalog: `GET /api/v1/games`
- Browser QA profile: `coin-catcher`
- Gameplay scenario: `coin-catcher-gameplay`

## Gameplay Scenario SDK reuse

The game uses the same `Gameplay Scenario SDK 1.0.0` as Starfall. Its deterministic controls are exposed only when `astraTest=1` is requested from a loopback hostname. Normal gameplay uses timed random coin/hazard spawning; deterministic QA disables random spawning and controls item placement through the frozen `window.__ASTRA_GAME_TEST__` contract.

The registered scenario verifies keyboard movement, coin collection and score, coin removal, progression to level 2 at 50 points, hazard collision/life loss, and continued play after a nonfatal hit. The shared browser engine passed the scenario on desktop and mobile (2/2 runs), including touch input, with no console errors, page errors, failed requests, or HTTP errors. The API also verifies that the HTML, CSS, and JavaScript routes are served successfully.

## Current scope

This is a playable prototype, not a production game release. It uses generated geometric visuals and no external assets. Audio, persistence/high scores, difficulty balancing, accessibility review, and long-duration performance budgets remain future work.

