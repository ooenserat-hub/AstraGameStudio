# Roadmap

## Phase 0 — Repository foundation
- [x] Create private repository and baseline documentation.
- [ ] Confirm Windows workstation connectivity and hardware/toolchain capability.
- [ ] Select a supported Unreal Engine version after checking current Epic requirements.

## Phase 1 — Technical proof
- [ ] Create a minimal Unreal project outside this repository.
- [ ] Verify editor launch, project open/save, and Windows packaging.
- [ ] Verify Android packaging with compatible SDK/NDK/JDK.
- [ ] Record exact versions, commands, and test evidence.

## Phase 2 — Astra platform core
- [ ] Define project manifest and workspace model.
- [ ] Implement launcher and project creation workflow.
- [ ] Implement engine adapter and health diagnostics.

## Phase 3 — Editor MVP
- [ ] Editor shell, scene viewport, hierarchy, inspector, and asset browser.
- [ ] Play/pause/stop and save/reopen workflows.
- [ ] Basic plugin and template discovery.

## Phase 4 — AI-assisted development
- [ ] Permissioned tool API and auditable action log.
- [ ] Planning and scene agents.
- [ ] Code, asset, test, and build agents with validation gates.

## Phase 5 — Release workflow
- [ ] Windows build pipeline.
- [ ] Android APK pipeline.
- [ ] Automated regression tests and packaging checks.

All unchecked items are planned, not completed.

## Android game production — Afterfall (active)
- [x] Create a distinct Android-first survival game project and manifest.
- [x] Implement movement, infected AI pursuit, melee combat, scrap drops/pickups, health, stamina, and wave progression.
- [x] Register Afterfall in the game catalog and browser QA profile registry.
- [x] Pass deterministic desktop and mobile browser gameplay acceptance.
- [x] Build and sign a local Android debug APK; verify APK signature and zip alignment.
- [ ] Install and play on a physical Android device; validate lifecycle, touch, thermals and frame pacing.
- [ ] Replace procedural placeholder art with commissioned/original production assets, animation, sound and VFX.
- [ ] Add save/progression, settings, accessibility and difficulty/balance playtests.
- [ ] Complete store compliance, privacy review and monetization before enabling purchases or ads.
- [ ] Produce a release-signed APK/AAB with a protected production key and reproducible release pipeline.

Current acceptance evidence and release blockers: [Afterfall game status](Docs/AFTERFALL_GAME.md).

## Open-source ecosystem integration (active)
- [x] Preserve existing Khronos glTF Validator and Playwright Core integrations.
- [x] Add six-tool integration registry with license metadata and local runtime discovery.
- [x] Expose integration status through local API and Editor UI.
- [x] Add integration registry/API tests and license/asset/quality documentation.
- [ ] Pin and audit exact upstream revisions for Godot, Blender, Krita, Material Maker and Tracy.
- [ ] Implement and validate tool-specific automation adapters against installed runtimes.
- [ ] Complete Blender → GLB → validator → Godot import round-trip.
- [ ] Complete Krita and Material Maker asset export workflows.
- [ ] Add Tracy instrumentation to a real game runtime and establish measured performance budgets.
- [ ] Add engine-neutral build/export orchestration and evidence-backed quality scoring.
