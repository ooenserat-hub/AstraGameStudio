# Scene Runtime

## Purpose
Scene Runtime loads a saved Scene Studio document from the local scene API and renders it in a separate runtime page. It provides a practical scene playtest loop without modifying the saved scene.

## Launch
From Scene Studio, choose a project, load a saved scene, then select **Run scene**. The runtime opens at:
`/scene/?projectId=<project-id>&sceneId=<scene-id>`

## Runtime behavior
- Fetches the saved scene from `GET /api/v1/scenes/<sceneId>?projectId=<projectId>`.
- Renders rectangle, circle and triangle objects at their stored coordinates and colors.
- Provides a controllable player marker using WASD/arrow keys or touch dragging.
- Uses shape-aware circle collision against rectangles, ellipses (circle scene objects), and triangles; triangle corner false-positives from AABB-only checks are avoided.
- Resolves horizontal and vertical movement independently so the player can slide along blocked geometry.
- Scales the canvas to the saved scene dimensions.
- Uses the shared `scene-camera.mjs` module for World Space/Screen Space conversion, cursor-anchored zoom and pan.
- Normalizes legacy v1 scene documents and supports v2 groups; hidden groups are not rendered and their objects do not participate in collision checks.
- Provides zoom buttons and wheel zoom; touch/keyboard movement remains in world coordinates after camera transforms.

## Current boundaries
This is an in-platform 2D scene playtest runtime, not a production engine export target. It has no sprite animation, audio, rigid-body physics, scripting, camera follow, save-state, multiplayer, or Unreal integration. Collision is geometric overlap testing for the supported primitive shapes; it is not a general-purpose physics solver. Camera state is temporary viewport state and is not persisted in the scene document.
