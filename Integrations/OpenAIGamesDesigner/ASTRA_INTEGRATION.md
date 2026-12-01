# AstraGameStudio Integration: OpenAIGamesDesigner

## Upstream provenance

- Repository: https://github.com/openaigames/OpenAIGamesDesigner
- Imported source commit: bf30148e34f259ed8fbf8d1498cb0f8d6d7d4bd3
- Upstream license: MIT
- Source snapshot: 2026-11-30
- Integration type: selective source vendoring with Astra-native discovery API

## What was imported

- 16 specialist game-production skills and their supporting references/scripts.
- Workflow definitions for project intake, prototype, stage execution, content production, and delivery.
- JSON schemas for projects, tasks, assets, animation, observations, and evidence.
- Engine adapters and source integrations for Unreal, Godot, Unity, Phaser, and web engines.
- Animation timing, motion playback, and motion processing source modules, including Unreal plugin source.
- Asset workflow, asset provenance, quality review, versioning, taxonomy, and handoff source modules.
- Upstream tests, templates, license index, and license texts.

The upstream workbench web bundle was deliberately excluded to avoid importing a second competing editor and a large bundled Three.js distribution. AstraGameStudio remains the primary application and UI.

## Astra-native connection

Platform/Engines/open-source-capability-catalog.mjs exposes the imported skills and workflows through a constrained, read-only catalog. The API exposes:

- GET /api/v1/capabilities
- GET /api/v1/capabilities/:id
- GET /api/v1/workflows
- GET /api/v1/workflows/:id

The TaskExecutionEngine also registers production-capability-context. A project-scoped task loads the selected specialist instructions, the project identity, the user brief, and a bounded supporting-file inventory into a persisted AgentRun. It marks the handoff READY_FOR_AGENT; it does not claim an AI model has executed the skill. The detail endpoint returns the selected skill's instructions and safe, project-relative supporting-file inventory. An orchestration agent can load these instructions as specialist production context rather than discovering or copying repositories manually.

## Capability mapping

- Planning/design: concept, game design, preproduction, technical design.
- Production: level design, character art, environment art, animation, audio, VFX, UI/UX, art direction.
- Engineering: technical art, combat systems, numerical design.
- Quality: prototype validation, animation and asset review, project evidence and workflow contracts.

## Runtime and service policy

Source availability does not mean every provider is free or locally runnable.

- External image, audio, video, and 3D-generation provider adapters are imported as source but are not automatically invoked.
- External providers and network access are disabled by default in the Astra integration manifest.
- The Poly Haven catalogue adapter is a read-only public catalogue integration; individual assets remain subject to the asset page's CC0 evidence and API terms.
- Blender, Unreal, Godot, Unity, and other native tools must be independently discovered and validated before execution.
- No API keys, provider credentials, model weights, or paid-service credits were imported.
- Imported Python tools require Python 3.10+ and any optional dependencies documented by their upstream modules. The current BLADE workstation did not expose a Python launcher during this integration, so those Python workflows are source-integrated but not runtime-validated on this machine.

## License and notices

The upstream MIT license is retained as LICENSE. Upstream third-party notices and the full license index are retained. The bundled Three.js workbench web directory was excluded; its code is not part of this import. Third-party assets and model weights are not included or relicensed by this integration.

## Status

- Source acquired: yes.
- License inspected: yes (MIT; third-party notices retained).
- Source imported: yes.
- Astra capability discovery API: implemented in this integration cycle.
- Agent consumption: available through the capability detail API; a full autonomous AI planner/model host remains a separate platform capability.
- Python/engine runtime validation: pending local toolchain availability.
