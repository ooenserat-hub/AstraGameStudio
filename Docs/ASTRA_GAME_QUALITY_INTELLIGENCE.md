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
