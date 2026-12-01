# Astra Game Quality Intelligence

## Implemented and verified

- Khronos glTF Validator: structured glTF/GLB conformance checks and registration quality gate.
- Playwright Core: browser game QA with desktop and touch/mobile contexts, input simulation, gameplay scenarios, console/page/network error capture, screenshots and SHA-256 evidence.
- Gameplay Scenario SDK: bounded steps, assertions, timeouts and structured evidence.
- Game test profiles: fixed trusted route/selector/HUD/scenario contracts.
- Existing Starfall and Coin Catcher gameplay scenarios are tested through the task engine.

## Quality dimensions

| Dimension | Current evidence source | Remaining work |
|---|---|---|
| Visual | screenshots, canvas sizing, model metadata | image-quality rubric, reference comparisons, human art review |
| Gameplay | deterministic scenario assertions and state snapshots | balance metrics and human playtesting |
| Performance | browser frame telemetry and optional heap data | Tracy client instrumentation, device baselines and budgets |
| Game design | imported specialist workflows | measurable design rubric and human review |
| UX | browser interaction and responsive checks | accessibility audits and moderated usability tests |
| Reliability | runtime errors, failed requests, build/test outcomes | long-session soak tests and crash aggregation |

## Scoring policy

Do not compute a single authoritative quality score until each dimension has a defined measurement method, evidence requirement, confidence, and coverage. Report automated measurements, AI-assisted judgments, and human playtest findings separately. Missing evidence is `not-evaluated`, not a zero or a fabricated pass.

Tracy is registered but not installed on BLADE. Its presence alone would not provide instrumentation; the game/application must emit compatible profiling data.


## Production release gate policy — 2026-12-01

Added `Platform/Engines/game-production-readiness-gate.mjs` as a deterministic release-policy evaluator. It blocks a game unless all of the following are true:

- The declared runtime is an approved production 3D engine (`unreal-5`, `godot-4`, or `unity-6`).
- The game manifest status is `production-candidate` or `release-candidate`.
- A matching engine runtime is present and the project build has been validated.
- The manifest declares a non-empty production asset inventory.
- Eight evidence categories each have `status: passed`, a non-empty bounded evidence reference, and a parseable verification timestamp: engine build, 3D assets, character animation, combat validation, performance budget, physical-device playtest, accessibility review, and release security review.

The evaluator returns explicit blocker codes and missing evidence rather than a subjective aggregate quality score. Tests prove the current Afterfall Canvas 2D alpha is blocked and a fully evidenced synthetic release candidate passes the policy evaluator. Focused tests: 5 passed, 0 failed.

Important boundary: this is currently a pure policy evaluator with unit tests, not yet an API-enforced release workflow. Evidence references are structurally validated by the evaluator but must be independently collected and verified by trusted server-side integrations before wiring it to a release endpoint. A synthetic passing fixture is policy test coverage, not proof that any actual game is production-ready. Unreal/Godot/Unity engine execution is still not verified on BLADE.


### API enforcement status update — 2026-12-01

The policy evaluator is now exposed through `GET /api/v1/games/{gameId}/production-readiness` for the three checked-in game manifests. The route reads the manifest from the repository's fixed, server-controlled game registry, performs live Unreal installation discovery, evaluates the release policy, and writes a structured diagnostic (`GAME_PRODUCTION_GATE_BLOCKED` or `GAME_PRODUCTION_GATE_PASSED`). Unknown game IDs return 404. API integration tests verify the current Afterfall route returns BLOCKED and records its diagnostic.

Security boundary: this endpoint currently supplies no release evidence (`evidence: {}`), so it cannot approve a release. That is intentional. It does not accept client-asserted evidence or trust user-authored evidence JSON. Next integration must collect evidence from server-controlled test/build jobs and validate artifact hashes, provenance, device/test identity, and timestamps before passing evidence to the policy evaluator. The current route is an enforced blocker/reporting path, not a completed commercial release pipeline.
