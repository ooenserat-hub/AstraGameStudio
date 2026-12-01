# AstraGameStudio — Agent Instructions

## Mission
Build an independent, AI-assisted game creation platform above Unreal Engine 5. AstraGameStudio owns project/workspace management, editor workflows, AI orchestration, automation and integrations. Unreal remains the underlying engine and runtime; do not fork or vendor Unreal.

## Source of truth
1. `PROJECT_MASTER_SPEC.md` — product mission and acceptance criteria.
2. `ARCHITECTURE.md` — layer boundaries and dependency direction.
3. `ROADMAP.md` — milestone status.
4. `DECISIONS.md` — accepted architecture decisions.
5. Relevant files under `Docs/` — subsystem contracts and known limitations.
6. `Docs/SESSION_HANDOFF.md` — latest verified continuation point; update it at the end of substantial work.

## Non-negotiable engineering rules
- Inspect the current branch, status, history and relevant files before changing code.
- Never restart from scaffolding when implementation already exists.
- Preserve legacy scene formats and user project data; migrations must be backward compatible.
- Keep engine-specific code behind adapters. Do not assume Unreal is installed on Android/Termux.
- Never commit credentials, private keys, keystores, engine binaries, APKs, generated builds or local databases.
- Use a feature branch for substantial work. Do not merge or rewrite `main` without explicit approval.
- Prefer real implementation and executable tests over plans, mock UI or unsupported completion claims.
- Run the relevant tests after every code change; run the full suite before reporting completion.
- Document what is implemented, what is only exposed, and what remains unintegrated.

## Current technical baseline
- Runtime and API are Node.js ES modules.
- Tests use Node's built-in test runner: `node --test Tests/*.test.mjs`.
- Scene document compatibility: v1 and v2 legacy inputs normalize to v3 hierarchy; Scene Studio saves v3 by default.
- Scene hierarchy code: `Games/SceneRuntime/scene-hierarchy.mjs`.
- Transaction core: `Games/SceneRuntime/scene-transactions.mjs`; Scene Studio uses it for edits, drag, ordering and bounded local Undo/Redo; saved scene history is also available through the durable history API.
- Scene persistence uses SQLite revision compare-and-swap, idempotency, persisted operation payloads and a SHA-256-linked integrity journal (migrations 005�006); server-side operation replay and durable Undo/Redo are implemented through shared operation execution, verified checkpoints, and monotonic history actions (migrations 007�008).
- Browser API/static serving: `Platform/Api/server.mjs`.
- Offline shell cache: `Editor/Web/sw.js`.

## Completion standard
A feature is complete only when code, integration, tests and documentation agree. Clearly distinguish unit-tested engine functionality from UI integration, durable persistence, Unreal integration and device-tested output.
