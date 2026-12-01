# MASTER CONTINUITY & RECOVERY PROTOCOL
## AstraGameStudio - Permanent Engineering Handoff

This file is the durable project handoff. Update it only with verified repository and test evidence.

## 1. Mission
Continue the existing AstraGameStudio project toward a professional commercial game-development platform and a publishable Android Survival game. Do not restart the project, replace its architecture, or repeatedly create foundational prototypes.

## 2. Fixed product decisions
- Platform: Android.
- Genre: Survival.
- Commercial model: Commercial.
- Visual direction: Premium.
- Development architecture: AstraGameStudio above Unreal Engine 5.
- Preserve existing specifications, architecture, decisions, and completed work.
- ElectronicCorrespondence remains an independent project.

## 3. Repository identity
- Repository: ooenserat-hub/AstraGameStudio
- Verified branch: work/scene-transaction-engine-v4
- Verified HEAD before this checkpoint update: ddbb63a06a53e0ca4b5cfe51e6433be59dd34993
- Remote: origin (https://github.com/ooenserat-hub/AstraGameStudio.git)
- Previous workstation path: C:\Users\user2\AstraGameStudio
- Repository visibility reported by GitHub metadata on 2026-12-01: Public. Review visibility before adding confidential material.
- Never assume an old branch, commit, local path, or artifact still exists without checking.

## 4. Verified local baseline at 2026-12-01
The local repository contains a substantial implementation beyond the documentation-only snapshot previously observed on GitHub main.

Verified local areas:
- Source, Platform, Editor, Games, Android, Integrations, SDK, Templates, Tests, and Tools.
- Scene transaction engine: Games/SceneRuntime/scene-transactions.mjs.
- Scene hierarchy: Games/SceneRuntime/scene-hierarchy.mjs.
- OpenEXR validator: Platform/Engines/exr-integrity-validator.mjs.
- Khronos glTF validator: Platform/Engines/gltf-validation-engine.mjs.
- Durable scene history and recovery tests are present.

The following commits were pushed to the feature branch:
- c64fd31 docs: record continuity publication checkpoint
- 065d4df test: harden OpenEXR integrity validation
- ddbb63a test: align acceptance checks with current game registry

The branch is published and tracks origin/work/scene-transaction-engine-v4.

## 5. Latest verified engineering checkpoint
Full automated test suite:
- Command: node --test --test-concurrency=1 Tests/*.test.mjs
- Result: 187 passed, 0 failed, 0 skipped.
- Serial execution is the accepted full-suite command because parallel browser tests caused resource contention and timing failures on this workstation.
- Focused scene, GLB, and EXR regression group: 50 passed, 0 failed.
- Browser Game API acceptance: 1 passed, 0 failed.
- Afterfall desktop/mobile Playwright acceptance: 1 passed, 0 failed.
- API domain and Godot adapter regression tests: 7 passed, 0 failed.

OpenEXR work:
- Reject duplicate channel names.
- Validate pLinear and reserved channel descriptor bytes.
- Validate both dataWindow and displayWindow extents.
- Reject pixel counts above 268,435,456.
- Added binary OpenEXR fixture tests for valid scanline files, non-zero data windows, pixel types, sampling, malformed headers, invalid channels, invalid dimensions, truncated payloads, and oversized chunk tables.
- No standalone .exr files were found in the repository. Generated fixtures are not equivalent to files exported by Blender or Material Maker; real exporter-produced EXR validation remains open.

Scene and GLB work:
- Scene hierarchy, transactions, atomic rejection, Undo/Redo, durable history across API restarts, recovery, and real-binary GLB fixture validation passed the recorded test groups.
- Do not claim physical Blender-exported assets have been accepted until such assets are tested.

## 6. Afterfall Android debug package evidence
- Project: Games/Afterfall (browser Canvas 2D game) and Android/Afterfall (native Android WebView wrapper).
- Package ID: com.astragamestudio.afterfall
- Version: 0.1.0, versionCode 1.
- Min SDK 23, target SDK 35, compile SDK 36.
- APK: Android/Afterfall/build/Afterfall-debug.apk
- Size: 16,925 bytes.
- SHA-256: 84ABB7DA1B08062FC115F4BA7D58582799CFE27A8EB71D4C9F23154A2FA95B48
- APK signature verification: v1, v2, and v3 passed.
- Zip alignment verification passed.
- AAPT package metadata and permissions were inspected; no Android permissions were declared.
- The package is a local offline WebView shell around the Canvas 2D game. It is NOT an Unreal Engine build and is NOT a release APK.
- No ADB device was attached to the Windows workstation during verification. The Android phone RMX3710 was reachable through its Termux Desktop Commander agent.
- The debug APK was transferred to the phone at ~/storage/shared/Download/Afterfall-debug-0.1.0.apk and its SHA-256 was rechecked on-device against the Windows build. termux-open was invoked to present the APK to Android; pm path did not report the package as installed at checkpoint time, so installation is NOT confirmed and requires the user's approval in the Android installer.
- The Windows host had approximately 0.12 GiB free RAM. An Android 36.1 system image exists but no AVD is configured; do not start an emulator under this memory condition.
- Physical installation, Android lifecycle, rendering, touch behavior, frame pacing, battery/thermal behavior, and resume/pause remain unverified.
- UnrealEditor.exe was not found in the standard Epic Games UE 5.4, 5.5, or 5.6 install paths on BLADE. This was not an exhaustive drive-wide search, so Unreal Engine availability remains unverified.
- Do not commit APKs, generated build output, or signing keys.

## 7. Non-negotiable engineering rules
- Inspect before modifying.
- Preserve existing implementations and all pre-existing uncommitted changes.
- No unsupported completion claims.
- No untested classes or engines marked complete.
- No duplicate foundational work.
- No destructive changes without explicit approval.
- Every meaningful change must have a commit.
- Stage and commit only explicitly intended files; never use blanket staging in a dirty working tree.
- Every completed milestone requires test evidence.
- Preserve original project specifications and decision records.
- Never commit credentials, signing keys, private tokens, or secrets.
- Keep generated binaries and engine distributions out of Git unless a documented licensing and repository decision explicitly permits them.

## 8. Session recovery procedure
At the beginning of every new conversation:
A. Read this document.
B. Inspect the actual local repository and GitHub remote.
C. Identify current branch, HEAD commit, upstream tracking state, working tree status, recent commits, changed files, open pull requests, and latest CI results.
D. Inspect the local working tree because GitHub alone cannot reveal uncommitted changes.
E. Compare actual implementation against the previous checkpoint.
F. Classify work as VERIFIED, INCOMPLETE, BLOCKED, or UNVERIFIED.
G. Resume from the exact next unfinished task.

## 9. Session checkpoint requirements
At the end of every work session, record:
- Last verified commit and branch.
- Remote publication status.
- Files changed.
- Classes/modules completed.
- Tests executed and exact results.
- Build/package results and artifact identifiers, where applicable.
- Known defects and blockers.
- Decisions made and their rationale.
- Remaining tasks.
- Exact next action and required dependencies/access.

Do not overwrite a newer checkpoint with stale information. Keep dated history in the execution journal or commit history.

## 10. Evidence and recovery priority
The source repository, reproducible build/test output, and verified CI evidence are the sources of truth. Historical conversation context is supplementary. If information is missing, investigate it. Do not invent it. A remembered test count or commit identifier is not evidence until tied to an actual source revision and test run.

## 11. Definition of done
A feature is complete only when:
- Its implementation exists in the identified source revision.
- Its integration works.
- Relevant positive and negative-path tests pass.
- Failure and recovery paths are tested where applicable.
- Evidence is recorded.
- Its status is reflected in the project checkpoint.

## 12. Current next action
Continue GitHub-side Afterfall production engineering. Next priority: implement a validated survivor inventory and crafting loop with deterministic gameplay acceptance, then add mission/objective progression and balance coverage. Android APK installation and physical-device validation are explicitly deferred until the user resumes APK work. The current Canvas 2D/WebView build remains an alpha shell, not the commercial Unreal Engine game target.
**CONTINUE EXISTING WORK. DO NOT RESTART. DO NOT LOSE THE MISSION.**

## 2026-12-01 - Afterfall Android diagnostic build 0.1.1

- Rebuilt the Android WebView wrapper as package `com.astragamestudio.afterfall`, versionName `0.1.1`, versionCode `2` (upgrade identity increments from 0.1.0/code 1).
- Added guarded startup diagnostics, persistent app-private startup log, WebView main-frame load error reporting, renderer-process exit reporting, JavaScript console forwarding, post-load JavaScript error/unhandled-rejection hooks, and lifecycle forwarding/cleanup.
- Offline security posture retained: no manifest permissions; network loads blocked; universal/file-URL cross-origin access disabled; mixed content blocked.
- Build command: `powershell -NoProfile -ExecutionPolicy Bypass -File Android/Afterfall/build-debug.ps1`.
- Build result: success. APK size 21,021 bytes; SHA-256 `F2990BB7748FDADEB821EDD1763EA2AD0CE3D96C3783E1389F439E5998D69108`.
- APK signature verification: v1/v2/v3 passed; zipalign verification passed. `aapt dump badging` confirmed package, versionCode 2, versionName 0.1.1, minSdk 23, targetSdk 35.
- Compared original 0.1.0 and diagnostic 0.1.1 signing certificate SHA-256; both are `bd23370ba8f4b6210b9cc77511f582941f213e4a9c7122dee4a09305b5081fef`, so the new APK is signature-compatible as an in-place update.
- Added `Tests/afterfall-android-wrapper.test.mjs`: 4 passed, 0 failed. These are static wrapper/security/lifecycle checks, not physical-device runtime tests.
- Copied the new APK to RMX3710 `/sdcard/Download/Afterfall-debug-diagnostic-0.1.1.apk`; phone SHA-256 exactly matches the build.
- Installation/update and runtime launch remain UNVERIFIED. Termux package-manager queries do not establish package presence; user must approve Android's installer and launch the updated app. No crash cause is claimed yet.
- No source commit or push made in this checkpoint. Existing modified/untracked worktree files were preserved; generated `Android/Afterfall/build/` artifacts remain ignored.

### Next action
Open the transferred 0.1.1 APK installer on RMX3710, approve the compatible update, launch Afterfall, and retrieve `afterfall-startup.log` or the on-screen diagnostic if it still fails. Then fix the evidence-backed cause and test gameplay/touch/lifecycle on-device. Keep the Canvas 2D/WebView alpha distinct from the Unreal Engine 5 commercial target.

## 2026-12-01 Afterfall 0.1.2 DEX packaging fix
- Device screenshot showed `NoClassDefFoundError: MainActivity$GameDiagnostics` at startup.
- Root cause confirmed in `Android/Afterfall/build-debug.ps1`: javac emitted `MainActivity$GameDiagnostics.class` and other nested/anonymous classes, but D8 was given only `MainActivity.class`; the APK therefore omitted the referenced inner class.
- Fixed D8 input to include every compiled `*.class` recursively. Bumped Android package to versionName `0.1.2`, versionCode `3` so it upgrades over 0.1.1.
- Rebuilt APK successfully. `dexdump` confirms `Lcom/astragamestudio/afterfall/MainActivity$GameDiagnostics;` is present in `classes.dex`.
- APK: `Android/Afterfall/build/Afterfall-debug.apk`, 25,117 bytes, SHA-256 `3D1CA82172B52452E4E8352467896644A89E0C6483814D064D511C95267F1FFE`.
- Signature verification v1/v2/v3 and zipalign verification succeeded. Signing certificate remains identical to 0.1.0/0.1.1: `bd23370ba8f4b6210b9cc77511f582941f213e4a9c7122dee4a09305b5081fef`.
- Updated wrapper static test expectations and class-presence assertion: 4 passed, 0 failed. Device installation/launch of 0.1.2 is NOT YET VERIFIED; ADB on BLADE sees no connected device. No commit/push. Preserve all other dirty work.


## 2026-12-01 — Afterfall v0.2.0 local progression
- Added a versioned local progress store (`astra.afterfall.progress`, schema v1) with migration from schema v0, strict numeric bounds, defensive parsing, and graceful storage failure handling.
- Recorded runs, victories, total kills/scrap/score/survival time, best score/wave, and longest survival time. Added a career strip to the game UI; progress remains on-device and is not uploaded.
- Added desktop/mobile browser scenario assertions for completed-run persistence and five unit tests covering defaults, reload accumulation, corrupt/out-of-range data, blocked storage, migration, and reset.
- Browser game version advanced to 0.2.0. Android wrapper/APK was not rebuilt or transferred.
- Focused Afterfall tests: 6 passed, 0 failed. Full serial suite: 196 passed, 0 failed, 0 skipped (113.5 seconds).
- Source files: `Games/Afterfall/save-system.js`, `afterfall.js`, `index.html`, `afterfall.css`, `game.json`; QA scenario and tests updated.
- Next: inventory and crafting gameplay loop; APK work remains deferred.

## 2026-12-01 Production readiness gate policy
- Added `Platform/Engines/game-production-readiness-gate.mjs`, a deterministic evaluator that blocks production release unless the manifest declares an approved 3D runtime (Unreal 5, Godot 4 or Unity 6), production/release-candidate status, matching validated engine build, non-empty asset inventory, and eight evidence categories (engine build, 3D assets, character animation, combat validation, performance budget, physical-device playtest, accessibility review, release security review).
- Added five unit tests. The current Afterfall `web-canvas-2d` / `alpha-playable` manifest is explicitly blocked; a fully evidenced synthetic Unreal release candidate passes the policy test only.
- Updated `Docs/ASTRA_GAME_QUALITY_INTELLIGENCE.md` with the policy and its boundaries. The evaluator is not yet wired to a release API; evidence references require trusted server-side verification before release enforcement.
- Full sequential repository suite: 201 passed, 0 failed, 0 cancelled, 0 skipped (69.59 seconds test duration). Syntax check passed.
- No engine was installed; no Unreal/Godot/Unity build is claimed. No APK/device work. Changes not yet committed at this checkpoint.


## 2026-12-01 API release gate integration
- Added `GET /api/v1/games/{gameId}/production-readiness` to `Platform/Api/server.mjs`. It reads only the fixed server-side game manifest registry, runs Unreal discovery, evaluates the release policy, and persists a diagnostic with blocker details. Unknown game IDs return 404.
- The endpoint intentionally supplies no user-provided evidence (`evidence: {}`), so the current games remain blocked. This prevents a client-authored JSON file from self-certifying a commercial release. Trusted evidence collection from build/test jobs, artifact hashes and physical-device runs remains future work.
- Added API integration test proving Afterfall is blocked for its Canvas 2D runtime, missing validated Unreal engine and absent release evidence; it also verifies diagnostics and 404 behavior.
- Focused tests: 10 passed. Full sequential suite: 202 passed, 0 failed, 0 skipped, 0 cancelled (57.61 seconds test duration).
- No APK or engine installation was attempted. No claim of 3D build or commercial readiness.


## 2026-12-01 Afterfall Godot 3D track created
- User approved Godot 4 as Afterfall's production engine, replacing the Unreal-first decision for this game. Existing browser Canvas 2D alpha remains as legacy; no existing files were deleted.
- Downloaded official Godot 4.7.2 stable Windows x86_64 portable archive to `C:\Users\user2\Tools\Godot-4.7.2` outside the repository. Local archive SHA-256: `731980F9608D61333E5BAF54A2EF17210ACC7A538446C0CB9969F002ACA1E953`. Godot `--version` returned `4.7.2.stable.official.ed1daf0bf`.
- Configured user environment variable `ASTRA_GODOT_EXECUTABLE` to the portable executable path and extended `OpenSourceIntegrationRegistry` to honor this explicit executable override.
- Created `Games/Afterfall3D/` native Godot project: `project.godot`, `scenes/main.tscn`, game/player/infected/scrap/touch-control scripts, launch information page, and game manifest. Includes procedural 3D sector, ruins, forest edge, lighting/fog, boundaries, player movement/melee/health, infected pursuit and obstacle steering, waves, scrap pickups, HUD, keyboard and touch controls. Geometry is still placeholder primitives, not production art.
- Registered `afterfall-3d` in the API game catalog, added `/afterfall-3d/` launch information route and Godot-aware production readiness discovery. The readiness gate intentionally remains BLOCKED because Godot project import/build and all release evidence are not yet verified.
- Added `Tests/afterfall-godot-project.test.mjs`, API tests and registry test. Focused suite: 15 passed, 0 failed.
- Godot headless editor/import attempt could not complete under severe memory pressure. Host is 3.63 GB RAM while official editor minimum is 4 GB; free memory dropped to ~20–80 MB. The process was stopped. Godot version is confirmed, but project parser/import/runtime/render/Android export have NOT been verified. Do not claim the project is playable until validated on a machine with adequate free RAM.
- User's existing local untracked paths `.astra/`, `.vscode/`, `Android/Afterfall/`, `Tests/afterfall-android-wrapper.test.mjs` remain untouched. Temporary PowerShell helper files `_tmp-update-godot-api.ps1` and `_tmp-add-production-route.ps1` were created during editing and should be removed before committing.
- No APK was built or changed.
