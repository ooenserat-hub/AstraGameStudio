# AstraGameStudio — Verified Session Handoff

Last verified: 2026-11-30

## Project identity
- Repository: https://github.com/ooenserat-hub/AstraGameStudio
- Local Windows workspace: `C:\\Users\\user2\\AstraGameStudio`
- Secondary Termux clone: `/data/data/com.termux/files/home/AstraGameStudio` (stale; still at bootstrap commit and must not be used as the current source of truth).
- Base `main`: `854f8394df70f4bc0912ed60ecc45c9fed8056ca`.
- Active working branch: `work/scene-transaction-engine-v4`.
- Latest implementation commit: `d53790e7d63cba120c7174e5ed7a75b48d539021` (`feat(scene): wire editor transactions and durable scene revisions`).
- Working tree is clean. Work is local only; it has not been pushed or merged.

## Product goal and architecture
AstraGameStudio is an independent AI-assisted game creation platform above Unreal Engine 5. It owns editor/workflow, project model, automation and AI integration. Unreal remains the external engine/runtime. Target development host is Windows; initial game outputs are Windows and Android. Do not replace Unreal or create a custom renderer as an MVP shortcut.

## What was verified on Windows BLADE
- Full project at `C:\\Users\\user2\\AstraGameStudio`.
- Platform API, SQLite migrations/repositories, web editor, Starfall sample game, scene runtime, tests and docs are present.
- Initial local source tree was untracked against the bootstrap commit; 91 safe source/docs/test files were checkpointed on the feature branch.
- `Android/Starfall/debug-signing.keystore` is excluded by `.gitignore`; APK/AAB/ZIP/build outputs and local data are excluded.
- A high-confidence scan found no GitHub/API token or private-key PEM patterns in source/docs.
- Node.js v26.13.0 is installed on BLADE.

## Scene Hierarchy status
### v3 hierarchy foundation
- v1/v2 compatibility through normalization to v3.
- Nested groups with maximum depth 8.
- Reference, duplicate-ID, cycle, parent and depth validation.
- Inherited visibility/lock resolution.
- Deterministic object/group ordering and multi-selection helper primitives.
- Scene Runtime already consumes v3 documents and hierarchy visibility.
- Scene Studio now normalizes loaded scenes to v3 and saves v3 by default.
- Remaining UI gaps: visible nested group tree, group-to-group drag/drop reparenting, nested layer stacks and multi-selection UI.

## Implemented in latest work
- Added `Games/SceneRuntime/scene-transactions.mjs` atomic transaction engine with revision validation, idempotency, rollback-on-invalid-operation, bounded Undo/Redo and observers.
- Operations include object/group creation, single/batch object property updates, group/object moves, multi-object reparent, group state, object/group ordering, object deletion, explicit ungroup and empty-group deletion.
- Enforced inherited locks and scene-bound validation for object edits.
- Scene Studio now uses the transaction engine for object creation, property edits, group creation/state/ungroup, object deletion, layer ordering and drag transforms. Dragging a group uses one atomic batch transaction. Undo/Redo is backed by the engine rather than the old local snapshot arrays.
- Served the module at `/scene-transactions.mjs`, included it in the offline shell cache and bumped cache to `astra-shell-v7`.
- SQLite migration `005_scene_revisions.sql` adds durable scene revisions and `scene_transactions`.
- SceneRepository updates use `BEGIN IMMEDIATE`, compare-and-swap revision checks, transaction IDs and SHA-256 payload fingerprints.
- API exposes `GET /api/v1/scenes/:id/transactions?projectId=...`; stale writes return HTTP 409 with revision details.
- Scene Studio reads revision on load and sends `expectedRevision` plus a transaction ID on save.
- Fixed app startup navigation race; browser E2E waits for `window.__astraReady`.
- Updated `Docs/SCENE_STUDIO.md`.

## Test evidence
- Full suite: `node --test Tests/*.test.mjs` → **74 passed, 0 failed**.
- Browser E2E: `node --test Tests/scene-studio-browser.e2e.mjs` → **1 passed, 0 failed**.
- Coverage includes schema v4→v5 upgrade preserving existing scenes, revision CAS, idempotent retry, stale-write conflict, durable save journal, transaction rollback, lock enforcement, batch transform and 1,000-transaction stress.
- Browser flow verified create, drag, layer reorder, engine Undo/Redo, save/reload, v3 conversion, group visibility/lock and object property edits.
- E2E uses a temporary SQLite database/workspace; no live user project data was modified.

## Known limitations — do not overclaim
- Browser transaction Undo/Redo is in-memory and resets when a scene is reloaded.
- Durable journal currently records scene create/save snapshots and payload hashes, not granular engine operations; server-side replay is not implemented.
- No automatic three-way merge; after HTTP 409 the editor must reload the latest scene before retrying.
- Scene Studio group selector is flat; nested hierarchy tree, nested group drag/drop and independent group layer stacks are not implemented.
- No production Unreal scene import/export integration is claimed.
- No APK/device validation is claimed.

## Next implementation tasks
1. Persist granular transaction operations and implement durable Undo/Redo/replay with integrity checks.
2. Build a visible nested hierarchy tree with group selection and drag/drop reparenting.
3. Add multi-select editing UI and nested group layer ordering.
4. Add E2E coverage for nested groups, reparenting, multi-selection and durable history recovery.
5. Verify the entire repository is tracked and perform a fresh secret/security review before any push; do not publish or change repository visibility without user approval.

## Recovery instructions for a new chat
Read `AGENTS.md`, this file, `PROJECT_MASTER_SPEC.md`, `ARCHITECTURE.md`, `ROADMAP.md` and `DECISIONS.md`. Inspect `git status`, `git log` and the active branch on BLADE. Continue from the feature branch; do not use the stale Termux clone or restart the project.
