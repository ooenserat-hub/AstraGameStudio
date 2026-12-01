# MASTER CONTINUITY & RECOVERY PROTOCOL
## AstraGameStudio â€” Permanent Engineering Handoff

> Durable project handoff. Update only with verified repository and test evidence.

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
- Repository: `ooenserat-hub/AstraGameStudio`
- Verified local working branch at 2026-12-01: `work/scene-transaction-engine-v4`
- Pre-continuity baseline HEAD: `f047a68` (`docs: refresh verified scene engineering handoff`).`r`n- Initial continuity protocol commit: `6c5f343` (`docs: add permanent engineering continuity protocol`), pushed to `origin/work/scene-transaction-engine-v4`.
- Remote: `origin` â†’ `https://github.com/ooenserat-hub/AstraGameStudio.git`
- Previous workstation path: `C:\Users\user2\AstraGameStudio`
- The local branch and working tree are authoritative for this checkpoint; remote publication must be separately verified.
- Repository visibility was reported as Public by GitHub metadata on 2026-12-01. Review visibility before adding confidential material.
- Never assume an old branch, commit, local path, or artifact still exists without checking.

## 4. Verified local baseline at 2026-12-01
The local repository at `C:\Users\user2\AstraGameStudio` contains a substantial implementation beyond the currently inspected GitHub `main` documentation snapshot.

Verified by local directory listing:
- `Source/`, `Platform/`, `Editor/`, `Games/`, `Android/`, `Integrations/`, `SDK/`, `Templates/`, `Tests/`, and `Tools/`.
- Existing tracked modifications and numerous untracked implementation/test files were present before this continuity file was added.
- Relevant scene and asset files include `Games/SceneRuntime/scene-transactions.mjs`, `Platform/Engines/exr-integrity-validator.mjs`, `Platform/Engines/gltf-validation-engine.mjs`, `Tests/scene-history-manager.test.mjs`, and `Tests/scene-durable-history.test.mjs`.

Important: these files were observed in the local working tree, but their tests and remote publication have not yet been re-run/verified in this checkpoint. Do not discard, reset, clean, or overwrite the pre-existing working changes.

## 5. Engineering continuation sequence
1. Preserve and inspect the current local working tree and recover branch/commit history.
2. Verify Scene Hierarchy v1/v2/v3 and scene transaction implementation.
3. Verify Undo/Redo, durable history, Atomic Rollback, and Recovery.
4. Complete OpenEXR validation and memory-safety testing, including real files and malformed inputs.
5. Validate real GLB and Blender assets.
6. Run performance and stress tests.
7. Run integration and regression tests.
8. Build the complete Survival gameplay loop.
9. Test on Android devices.
10. Verify release APK and publishing requirements.

Do not skip recovery and evidence gathering to jump into new implementation.

## 6. Non-negotiable engineering rules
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

## 7. Session recovery procedure
At the beginning of every new conversation:
A. Read this document.
B. Inspect the actual local repository and GitHub remote.
C. Identify current branch, HEAD commit, upstream tracking state, working tree status, recent commits, changed files, open pull requests, and latest CI results.
D. Inspect local working tree because GitHub alone cannot reveal uncommitted changes.
E. Compare actual implementation against the last checkpoint.
F. Classify work as VERIFIED, INCOMPLETE, BLOCKED, or UNVERIFIED.
G. Resume from the exact next unfinished task.

## 8. Session checkpoint requirements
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

## 9. Evidence and recovery priority
The source repository, reproducible build/test output, and verified CI evidence are the sources of truth. Historical conversation context is supplementary. If information is missing, investigate it. Do not invent it. A remembered test count or commit identifier is not evidence until tied to an actual source revision and test run.

## 10. Definition of done
A feature is complete only when:
- Its implementation exists in the identified source revision.
- Its integration works.
- Relevant positive and negative-path tests pass.
- Failure and recovery paths are tested where applicable.
- Evidence is recorded.
- Its status is reflected in the project checkpoint.

## 11. Current next action
Inspect the current scene/asset engine implementation and its tests without disturbing the existing dirty working tree. Establish the exact implemented state, run the focused tests, and record verified results. Then continue the Android Survival gameplay and release path.

**CONTINUE EXISTING WORK. DO NOT RESTART. DO NOT LOSE THE MISSION.**
