# Astra Autonomous Game Production

## Verified automation building blocks

- Project-scoped task execution and persisted agent-run lifecycle.
- Imported specialist production capabilities and workflow context.
- glTF/GLB validation task with an asset-import quality gate.
- Playable browser game smoke-test task using registered game profiles and trusted gameplay scenario handlers.
- Local game catalog with Starfall and Coin Catcher prototypes.

## Target production lifecycle

Specification → engine selection → project scaffold → scene/gameplay implementation → asset production/import → validation → playtesting → profiling → repair → regression → build/package → evidence report.

Each stage must produce a durable state, structured result, and evidence references. Failed quality gates block delivery until repaired or explicitly waived by an authorized user.

## Current limitation

The platform is not yet a fully autonomous AAA game generator. It currently has real task/QA/asset-validation building blocks, but no verified end-to-end natural-language-to-complete-3D-game pipeline. Godot, Blender, Krita, Material Maker and Tracy were not detected on BLADE at the last scan. Playwright Core is locally available. Do not label a production stage complete until a real workflow and its outputs have been tested.
