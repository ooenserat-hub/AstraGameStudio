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
Complete user-approved installation of the transferred debug APK on the RMX3710, then verify launch, touch controls, lifecycle, and rendering on the physical device. Do not claim installation until package presence and launch are confirmed. Separately establish the Unreal Engine 5 production path: UnrealEditor.exe was not found in standard install paths and must be located or installed before claiming an Unreal-based game build. The current Canvas 2D WebView APK is only a playable alpha shell, not the commercial Unreal game target.

**CONTINUE EXISTING WORK. DO NOT RESTART. DO NOT LOSE THE MISSION.**
