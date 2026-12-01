# AstraGameStudio

An AI-assisted game development platform built above Unreal Engine 5, targeting Windows development and Windows/Android game output.

**Current state:** local web editor and API, scene editing/history, three playable game projects (Starfall, Coin Catcher, and Afterfall), Afterfall v0.2.0 versioned local progression saves, browser gameplay QA, glTF validation, production-tool adapters, and an Open Source Integrations registry are implemented. Afterfall has a locally built and signature-verified Android debug APK; physical-device installation and Unreal packaging remain unverified. See [Afterfall game status](Docs/AFTERFALL_GAME.md). External Godot/Blender/Krita/Material Maker/Tracy runtimes remain optional and must be installed and workflow-validated separately.

Start here:
- [Master specification](PROJECT_MASTER_SPEC.md)
- [Architecture](ARCHITECTURE.md)
- [Roadmap](ROADMAP.md)
- [Decision log](DECISIONS.md)
- [Unreal integration plan](Docs/ENGINE_INTEGRATION.md)
- [AI Game Developer design](Docs/AI_GAME_DEVELOPER.md)

Unreal Engine is an external dependency and is not included in this repository. Review Epic's current licensing and platform requirements before distributing any derived tooling.
