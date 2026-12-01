# Open-Source Game Production Ecosystem

## Objective

AstraGameStudio is the system of record. External open-source projects are imported only as specialized capabilities behind Astra-owned contracts. The platform must not become a collection of unrelated launchers or duplicate editors.

## Integration 001 — OpenAIGamesDesigner

- Upstream: https://github.com/openaigames/OpenAIGamesDesigner
- Revision: bf30148e34f259ed8fbf8d1498cb0f8d6d7d4bd3
- License: MIT (upstream license retained)
- Imported source: Integrations/OpenAIGamesDesigner/
- Snapshot: 1,062 files, approximately 7.13 MB at import time.
- Imported: 16 skills, schemas, workflow definitions, engine adapters, animation/motion source, asset workflow and quality modules, tests, templates, and license texts.
- Excluded: upstream workbench web UI and its bundled Three.js distribution, to preserve Astra's editor as the single primary UI.

### New capabilities contributed

1. Specialist production planning and design instructions across concept, GDD, combat, levels, characters, environments, animation, audio, VFX, art direction, technical art, UI/UX, numerical design, and prototype validation.
2. Versioned project/asset/animation/evidence contracts and production stage definitions.
3. Source-level Unreal motion playback plugin and related animation pipeline modules.
4. Asset provenance, asset review, asset versioning, taxonomy, and technical-art workflow source.
5. Engine adapter references for Unreal, Unity, Godot, Phaser, and web projects.

### Astra connection

The Astra-native OpenSourceCapabilityCatalog discovers the 16 imported skills and workflow stages without executing upstream code. The API exposes the specialist instructions to an orchestration client through:
- GET /api/v1/capabilities
- GET /api/v1/capabilities/:id
- GET /api/v1/workflows
- GET /api/v1/workflows/:id

The TaskExecutionEngine also registers production-capability-context. A project-scoped task loads specialist instructions and supporting-file references into a persisted AgentRun and marks the result READY_FOR_AGENT for an authorized production agent. This is a real task-engine handoff, not a claim that an AI model has already generated assets.

The endpoints are local-only under the existing API origin policy. Paths are fixed by validated identifiers; symbolic links and out-of-root files are rejected. The manifest is checked against the pinned upstream commit.

### Runtime truth

The imported Python and native engine modules are source-integrated, not yet runtime-validated on BLADE. Python was not available through either the py launcher or python command during this cycle. Unreal/Blender/Godot/Unity execution requires separate toolchain discovery and validation. External image/audio/video/3D providers remain disabled by default. No keys, credentials, paid credits, or model weights were imported.

## Candidate decisions — no blind imports

| Candidate | Origin | License / dependency finding | Decision |
|---|---|---|---|
| Tencent behaviac | Tencent, China | BSD-3-Clause source, but BT/FSM overlap with Unreal's native AI behavior systems; repository includes third-party components | Reject as duplicate for current UE-first architecture |
| Tencent Hunyuan3D 2.1 | Tencent, China | Community license with territory and use restrictions; not a permissive OSI-style commercial license | Do not import or present as unrestricted open source |
| Tencent Game-Creation-Agents | Tencent, China | Apache-2.0 source, but end-to-end workflow expects Claude Code, OpenAI-compatible generation and Volcengine ARK services | Defer; isolate model-free verification components before any adoption |
| CUHK OpenGame | CUHK MMLab, Hong Kong | Apache-2.0; agent runtime expects an LLM endpoint and separate image/video/audio provider keys; no stable release identified in the reviewed README | Defer; its template/debug loop is distinct, but full import would add a second agent runtime and external-provider coupling |
| AutoTA | Regional origin not verified | No license could be established from the repository's own README; README explicitly says no license file exists | Reject: public visibility is not permission to copy |
| GameFactory-3A | Regional origin not verified | Apache-2.0 source; demo pipeline uses hosted Meshy/Mixamo and Hunyuan assets in several routes | Hold for a local-only module audit; do not import its hosted-service path |

No qualifying Indian-origin codebase was established in this research cycle with both a verified license and a distinct, production-ready capability that justified import. Do not fill a country quota by importing low-value repositories. Continue targeted India/Gitee/GitHub research in the next discovery cycle.

## Next integration priorities

1. Local asset technical-art pipeline: Blender-based mesh inspection, UV/material checks, retopology/reconstruction candidates, and deterministic asset receipts.
2. Playable-game verification: browser automation, scripted controls, runtime console capture, screenshot evidence, and repeatable pass/fail criteria.
3. Procedural world generation: source projects that add deterministic local geometry/terrain/world generation without paid model endpoints.
4. Autonomous orchestration: connect skill manifests to the task engine with dependency graphs, retries, idempotency, resource limits, and approval gates.

A capability is not production-ready merely because its source has been copied. Each item must pass license review, source inspection, integration tests, and a real workflow test before being marked production-validated.


## Integration 002 — Khronos glTF Validator

- Upstream: https://github.com/KhronosGroup/glTF-Validator
- Origin: Khronos Group, international open standards consortium.
- Source revision inspected: 40a561dad1bfaee4f1adbcb3d0fb0718fdf6b200 (2026-11-24).
- License: Apache-2.0; official LICENSE and NOTICES retained.
- Runtime package: official npm distribution gltf-validator 2.0.0-dev.3.10. This is a pinned development/pre-release build, not a stable release claim.
- Imported source: Integrations/KhronosGLTFValidator/package/ (nine package files; runtime and notices are hash-pinned in astra-integration.json).
- Astra modules: Platform/Engines/gltf-validation-engine.mjs and ModelAssetInspector.validateGltf().
- API: POST /api/v1/discovery/validate-model.
- Orchestration task: validate-gltf-asset.
- Automatic registration gate: discovery/register validates every discovered glTF/GLB before adding it to the asset catalog; invalid files are excluded and reported in rejectedAssets.

### Capability and non-duplication

This is a CAPABILITY UPGRADE to the existing ModelAssetInspector, not another model viewer or geometry parser. Astra continues to parse/preview geometry; Khronos Validator checks glTF 2.0 specification conformance and emits issue codes, severity, JSON pointers, and asset metadata.

### Autonomous workflow use

The TaskExecutionEngine now exposes a validate-gltf-asset task. It checks that the project is within the configured workspace, validates the selected glTF/GLB, and returns a persisted task/agent-run result with a PASSED or FAILED quality gate. A failed report explicitly blocks downstream import; this task does not silently repair assets.

### Security and resource controls

Project-relative resource preflight blocks URI schemes, absolute paths, traversal outside the project, symlinks, and files resolving outside the project. Limits: 64 MiB per asset/resource, 64 external files, 128 MiB aggregate external resources, and 100 reported issues. Validation is read-only and requires no network or paid service.

### Validation

- Khronos unit tests: 3 passed.
- API and task-engine integration tests: 2 passed, including automatic asset-registration rejection.
- External-resource boundary test: passed.
- Full repository suite after this integration cycle: 87 passed, 0 failed.
- Scene Studio browser E2E: 1 passed, 0 failed.

### Status

Source acquired: yes. License checked: yes. Runtime vendored and pinned: yes. Astra adapter and API connected: yes. Task Engine quality gate connected: yes. Automated tests: passed. Production validation across a real Unreal asset-import pipeline: pending.


## Integration 003 — Microsoft Playwright Core

- Upstream: https://github.com/microsoft/playwright
- Origin: Microsoft, United States.
- Source tag/commit: v1.65.1 / bbd948344ea9a60bf1e6f125c02ca99b2b51593b.
- License: Apache-2.0; LICENSE, NOTICE, and ThirdPartyNotices retained.
- Runtime: playwright-core 1.65.1; official npm package integrity and SHA-256 recorded in the integration manifest.
- Imported: ten official runtime files, approximately 6.67 MiB. Browser binaries, test runner, CLI, recorder, and trace viewer are excluded.
- Astra engine: Platform/Engines/browser-game-test-engine.mjs.
- Task type: playable-game-smoke-test.
- Current game route: Starfall at /game/.

### Capability classification

NEW CAPABILITY: reusable playable-game browser validation. Existing Scene Studio browser E2E uses direct CDP for editor regression; this engine adds game-specific desktop/mobile execution, locator-based interactions, keyboard/touch input, canvas layout checks, deterministic gameplay scenarios, runtime error/network capture, screenshots, and evidence hashes.

### Autonomous workflow

The GameTestProfileRegistry now resolves a registered game ID to a fixed route, selectors, HUD contract, and allow-listed gameplay scenario; unregistered IDs fail before browser launch. The current built-in profile is Starfall. The TaskExecutionEngine runs the selected profile in desktop 1280x800 and touch/mobile 390x844 contexts. It checks game startup, exactly one visible canvas and its CSS/backing dimensions, initial HUD values (score=0, lives=3, level=1), and that the start overlay is hidden. Initial HUD assertions are snapshotted before gameplay so later state changes cannot corrupt the baseline. A bounded one-second requestAnimationFrame sample reports FPS, frame count, visibility, and optional Chromium JS heap readings; this is telemetry, not a device-independent performance budget. It also captures JavaScript console/page errors, failed requests, HTTP errors, and screenshot evidence with SHA-256. Runs persist through the existing task/AgentRun lifecycle; screenshots are written under the selected project at .astra/quality/browser/.

A failed check returns qualityGate FAILED and directs the production workflow to block delivery. Starfall now runs a deterministic combat scenario in both viewports: keyboard movement, firing and +10 score, three collisions and life depletion, Game Over overlay, and restart/reset. A collision boundary matrix then checks a 26px near miss (no life loss), exact 25px contact (no life loss under the current strict < rule), and 20px overlap (one life lost). Mobile also verifies pointer/touch movement. Test controls are exposed only with astraTest=1 on loopback hostnames; the engine itself only targets loopback. This validates the current game logic path, but is not a substitute for human playtesting, balance review, or calibrated performance budgets.

### Local runtime and constraints

The BLADE workstation has Microsoft Edge 158.0.4370.45. Playwright Core 1.65.1 launched and tested against it without downloading a browser. Playwright's pinned browser metadata targets Chromium 159.0.8154.6; custom executable compatibility is verified on this workstation but is not guaranteed for every browser build.

The engine permits loopback targets only, uses a bounded selector/key allow-list, and writes evidence only inside the selected project. It requires no cloud service, paid API, browser download, or recurring subscription.

### Validation

- Playwright engine unit/security tests: 2 passed; game profile registry tests: 4 passed.
- API and Task Engine desktop/mobile gameplay integration: passed.
- Deterministic gameplay assertions per viewport: 8 passed (keyboard movement, firing/scoring, collision/life loss, game-over overlay, restart/reset, near miss, exact boundary, overlap).
- Mobile pointer/touch movement assertion: passed.
- Initial HUD assertions per viewport: 4 passed (score, lives, level, start overlay).
- Canvas layout contract: passed on desktop and touch/mobile.
- Repeated gameplay stability runs: 3/3 passed after isolating the initial mobile tap and waiting on the collision-state predicate rather than a fixed short delay.
- Desktop viewport: passed.
- Touch/mobile viewport: passed.
- Console errors, page errors, failed requests, and HTTP errors: zero.
- Screenshot files: generated, size-checked, and SHA-256 verified.
- Final verification after this cycle: full repository suite 91/91 passed; Scene Studio browser E2E 1/1 passed.

### Status

Source acquired and pinned: yes. License checked: yes. Runtime imported: yes. Astra adapter and Task Engine connected: yes. Desktop/mobile deterministic gameplay scenario: tested. Player movement, firing/scoring, collision/life loss, game-over and restart: tested for Starfall. Registry infrastructure is implemented and Starfall is registered; additional game profile definitions and scenario implementations, balance testing, calibrated performance budgets, and long-session testing remain pending.

### Gameplay scenario separation

The Playwright browser engine delegates deterministic game-specific behavior through `Platform/Engines/gameplay-scenario-registry.mjs`. Scenario implementations live under `Platform/Engines/gameplay-scenarios/`; the current trusted handler is `starfall-combat.mjs`. The registry statically imports handlers and accepts only registered identifiers. It does not load arbitrary modules or execute user-provided code. The Starfall implementation preserves eight deterministic assertions and the engine retains the mobile touch assertion. This is an extensible code boundary, not a generic scenario language: Starfall is the only implemented scenario at present.

### Gameplay Scenario SDK

A versioned SDK contract is documented in `Docs/GAMEPLAY_SCENARIO_SDK.md`. It standardizes named actions, bounded timeouts, assertions, and structured evidence. Trusted scenario modules are statically imported by the scenario registry; remote callers cannot submit executable steps. The first migrated implementation is Starfall combat only. Each additional game still requires its own reviewed profile, scenario module, and observable test contract.

## Integration 004 — Godot, Blender, Krita, Material Maker, Tracy, and Playwright Toolchain Registry

The Astra-native `OpenSourceIntegrationRegistry` now defines the six requested tools and exposes local runtime diagnostics through:
- `GET /api/v1/integrations`
- `GET /api/v1/integrations/:id`

The Editor includes an Open Source Integrations screen, served locally at `/screens/integrations.mjs` and included in the offline shell cache. The screen reads live API status; it does not invent installation states or launch arbitrary executables.

### Registered tools and intended boundaries

| Tool | License declared for upstream source | Astra role | Integration mode |
|---|---|---|---|
| Godot Engine | MIT | Optional 2D/3D engine; Unreal remains the primary engine direction | External runtime adapter boundary; executable discovery implemented |
| Blender | GPL-3.0-or-later | 3D content authoring and background Python workflows | External process boundary; executable discovery implemented |
| Krita | GPL-3.0-or-later | 2D art, textures and sprite authoring | External process boundary; executable discovery implemented |
| Material Maker | MIT | Procedural material authoring | External process boundary; executable discovery implemented |
| Tracy Profiler | BSD-3-Clause | Instrumented CPU/frame-time profiling | External profiler boundary; executable discovery implemented |
| Playwright | Apache-2.0 | Browser/game QA | Existing pinned local Playwright Core runtime reused; browser availability reported separately |

### Runtime truth on BLADE at the last scan

- Godot: not installed/detected.
- Blender: not installed/detected.
- Krita: not installed/detected.
- Material Maker: not installed/detected.
- Tracy: not installed/detected.
- Playwright Core: local runtime ready, version 1.65.1; browser discovery is reported separately.

This registry performs bounded local file discovery and version probes for known executable names only. It does not install software, clone upstream repositories, execute shell commands from API input, or claim that an executable's presence proves every workflow is functional.

### Explicit integration limits

This milestone establishes real discovery, license metadata, API exposure, and UI visibility. It does NOT yet claim full Blender/Krita/Material Maker/Godot project automation, Tracy instrumentation, or a complete cross-tool asset pipeline. Those require tool-specific adapters, installed runtimes, version-pinned source review, and end-to-end evidence. New upstream source has not been vendored merely to make the dashboard appear complete.

### Security and operational constraints

- Executable names and discovery roots are fixed in trusted code.
- No user-provided command line or shell execution is accepted.
- Full local executable paths are not exposed by the diagnostics API.
- Version probes use fixed arguments and a bounded timeout.
- Missing applications remain `not-installed`; no download/install action is implied.
- Godot is optional and does not replace the existing Unreal Engine project decision.
