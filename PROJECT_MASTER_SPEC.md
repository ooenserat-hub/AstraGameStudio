# AstraGameStudio â€” Master Project Specification

## Mission
Build an independent, AI-assisted game creation platform on top of Unreal Engine 5. AstraGameStudio owns the workflow, project model, editor experience, automation, and integrations; Unreal remains the underlying engine and runtime.

## Target platforms
- Development host: Windows PC.
- Initial game targets: Windows and Android.

## Product principles
1. Do not rewrite or vendor the Unreal Engine source as part of this repository.
2. Keep engine-specific code behind adapters/interfaces where practical.
3. AI agents must use explicit, auditable tools and validate changes; a chat response is not an implementation.
4. Preserve user project data and require confirmation for destructive operations.
5. Keep credentials out of source control; use environment variables or an OS secret store.
6. Prefer small, testable milestones over broad unverified scaffolding.

## MVP acceptance criteria
- Create and reopen a game project.
- Open a 3D scene and add/move an object.
- Play, pause, and stop the project.
- Save and reload project state.
- Produce a Windows build and an Android APK using a compatible Unreal installation/toolchain.
- An AI agent can create or modify a scene through validated editor tools.
- Automated tests cover core project and tool workflows.

## Initial scope
Project/workspace management, editor shell, asset and plugin discovery, AI orchestration, engine integration adapter, templates, diagnostics, tests, and documentation.

## Out of scope for the initial MVP
A custom replacement for Unreal Engine, a full custom renderer, an unbounded autonomous agent, and committing engine binaries or large generated assets to Git.

## Status
Implementation in progress. The repository contains a local editor/API, scene runtime and durable history, three playable game projects, Playwright gameplay QA, Khronos glTF validation, production-tool adapters and local open-source tool discovery. Afterfall now has a locally built, signature-verified Android debug APK using a native WebView shell; no physical Android installation has yet been verified. A verified Unreal project/build is still not claimed; Godot is an optional secondary engine, not a replacement for the Unreal-first platform direction.
