# Scene Studio

## Purpose
Scene Studio is the first editable scene-document workflow in AstraGameStudio. It is a lightweight 2D composition tool, not an Unreal Editor replacement or a 3D level editor.

## Scene document versions
- **v1 (legacy):** version, width, height, background and up to 500 primitive objects. Existing saved v1 documents remain readable.
- **v2:** preserves the v1 scene fields and adds up to 100 flat groups.
- **v3 hierarchy model (engine/API foundation):** adds parentId nesting (maximum depth 8), per-object layer order, inherited visibility/lock state, and deterministic selection helpers. v1/v2 remain readable; conversion is in-memory until explicitly saved. Each group has a unique id, name, visible flag and locked flag. Each object may reference one group through `groupId`; null means ungrouped.
- Scene Studio normalizes loaded v1/v2 documents in memory to v3. The saved database record is upgraded only when the user explicitly saves it.
- Group references must point to a group in the same scene; object IDs and group IDs must be unique.

Scene documents are persisted in the local SQLite `scenes` table and scoped to a registered project. They do not write into or modify source game files.

## API
- `GET /api/v1/scenes?projectId=<id>` — list scene metadata
- `GET /api/v1/scenes/<sceneId>?projectId=<id>` — load a scene document
- `POST /api/v1/scenes` — create a scene
- `PUT /api/v1/scenes/<sceneId>` — update a scene

The API validates scene version, object count, supported primitive types, IDs, numeric bounds and color format. Scene JSON is limited by the shared 64 KiB request-body cap.

## UI
Open **Scene Studio** in the local app. Select a project, create a scene, add rectangle/circle/triangle primitives, select and drag objects, edit position/size/color, reorder layers, then save. Undo/Redo covers object edits, movement, deletion and layer ordering.

## Groups and layers
- Group all currently ungrouped objects into a named group.
- A group can be hidden or shown and locked or unlocked.
- Dragging any member moves the full group while preserving member offsets and scene bounds.
- Locked groups cannot be selected for dragging or edited/deleted through object controls.
- Ungroup removes the group container but preserves its objects and positions.
- The v2 editor UI remains flat; the v3 hierarchy engine provides nested group validation and operations, inherited state, ordering and multi-selection primitives. A visual hierarchy-tree editor and drag/drop reparenting UI are still pending.
- Object draw order remains the scene object array order; groups do not yet have independent layer stacks.

## Camera and coordinate system
- Scene object coordinates remain in **World Space** and are independent of viewport zoom or pan.
- `scene-camera.mjs` provides shared `createCamera`, `worldToScreen`, `screenToWorld`, `zoomAt` and `panBy` functions.
- Zoom is clamped to 25%–400%; pointer-anchored zoom keeps the world point under the cursor stationary.
- Zoom controls and wheel zoom are available. Pan uses Space+drag, middle/right mouse drag, or the Pan View toggle (including touch input).
- Camera state is viewport state only; it is not written into scene documents.

## Transaction engine v4 foundation
- `Games/SceneRuntime/scene-transactions.mjs` provides atomic in-memory scene transactions over normalized v3 documents.
- Supported operations: create objects/groups, patch object properties singly or in batches, move groups/objects, multi-object reparent, update group state, reorder objects/groups, delete objects, ungroup containers while promoting their direct children, and delete only empty groups.
- Each transaction validates against an expected scene revision, applies to a private working copy, validates the final hierarchy, and publishes only after commit.
- Transaction IDs are idempotent within the engine instance; reusing an ID with different operations is rejected.
- Undo/Redo use bounded snapshots and keep revision numbers monotonic. A bounded journal records commits and history actions.
- The module is served to the browser and included in the offline shell cache. Scene Studio now uses it for object creation, validated property edits, group creation/state/ungroup, object deletion, layer reorder, drag transforms and engine-backed Undo/Redo.
- SQLite migration 005 adds durable scene revisions; migration 006 adds operation payloads and a SHA-256 hash chain; migration 007 adds immutable scene recovery checkpoints to each journal entry. Scene updates use compare-and-swap revision checks and transaction IDs for idempotent retries. The editor sends the revision it loaded and reports conflicts instead of silently overwriting another editor's changes.
- On each explicit scene save, the editor submits its pending granular transaction journal, including operation payloads and undo/redo snapshot markers. SQLite stores that payload atomically with the scene snapshot and revision. Each new record is linked to the previous verified record by SHA-256; the transactions API reports integrity status and detects payload/hash-chain tampering. The persisted journal is an auditable operation record with immutable scene checkpoints. GET /api/v1/scenes/:id/recovery?projectId=... previews the latest verified checkpoint. POST /api/v1/scenes/:id/recovery restores that checkpoint only when the caller supplies the current expected revision; restore creates a new monotonically increasing revision and a SCENE_RECOVERY hash-chain anchor. Historical corruption remains reported rather than being hidden. GET /api/v1/scenes/:id/replay?projectId=... verifies deterministic replay from each prior checkpoint. TRANSACTION entries are applied through the same scene operation executor used by the editor; UNDO/REDO entries establish validated snapshot boundaries; each result is compared structurally with its persisted checkpoint. Replay fails closed when the hash chain is damaged, an operation is unsupported or malformed, or the replay result differs from the saved snapshot. Replay is read-only and does not mutate scene data. Migration 008 adds durable undo/redo revision stacks. GET /api/v1/scenes/:id/history?projectId=... exposes availability and bounded depth; POST to the same route with action=undo|redo, expectedRevision and transactionId applies a saved checkpoint as a new monotonically increasing scene revision. History actions are atomic, hash-chained and fail closed when journal integrity is damaged. New saves append the prior revision to Undo and clear the Redo branch. The editor prefers local unsaved undo/redo; when its local stack is exhausted after reload, it uses durable server history.

## Current limits
- 2D primitives only; no imported sprite rendering, resize handles, physics engine, animation timeline, tilemaps or 3D scene graph.
- Legacy v1/v2 documents remain readable. Scene Studio normalizes loaded scenes to v3 hierarchy and saves v3 documents by default.
- Scene documents are platform data; the current runtime can playtest these documents, but there is no Unreal scene import/export pipeline yet.
- The current group selector is flat: nested group tree navigation, group-to-group drag/drop reparenting and independent nested layer stacks are not implemented.
- Revision conflicts require the editor to reload the latest scene before retrying; there is no automatic three-way merge.


## Scene History Manager

The scene history manager exposes verified immutable checkpoints and keeps the revision sequence monotonic.

- `GET /api/v1/scenes/:id/history/versions?projectId=...` lists verified snapshots (bounded to 200).
- `GET /api/v1/scenes/:id/history/diff?projectId=...&fromRevision=...&toRevision=...` returns a deterministic structural diff (maximum 1,000 changes).
- `POST /api/v1/scenes/:id/history/restore` accepts `projectId`, `revision`, `expectedRevision`, and `transactionId`. It creates a new `SCENE_RESTORE` checkpoint; it never rewrites or deletes prior revisions.
- Scene Studio's Version history panel loads verified versions, compares a selected revision with the current revision, and restores a selected snapshot after explicit confirmation.
- History reads fail closed on integrity failure. Restore and durable Undo/Redo reject damaged journals; the separate Recovery action is the supported recovery path.
- Snapshot restore uses the same SQLite transaction, optimistic revision check, and SHA-256 journal chain as normal scene writes.
- The durable undo/redo stacks are bounded to 100 revision references and survive API restarts.
