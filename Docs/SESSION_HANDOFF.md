
## 2026-11-30 — Open-source integration registry and UI

- Added `Platform/Engines/open-source-integration-registry.mjs` for Godot, Blender, Krita, Material Maker, Tracy and the existing vendored Playwright Core runtime.
- Added local API endpoints `GET /api/v1/integrations` and `GET /api/v1/integrations/:id`.
- Added the Open Source Integrations Editor screen, navigation entry, static route and service-worker cache entry.
- Added registry, API and real-browser UI tests.
- Added license matrix, third-party notices, integration status, asset pipeline, quality intelligence and autonomous production documents.
- BLADE scan: Godot, Blender, Krita, Material Maker and Tracy not detected; Playwright Core 1.65.1 ready with a local compatible browser.
- Full test suite: 103/103 passed. No commit, push or merge performed.
- Important: this milestone implements discovery/API/UI, not the full per-tool automation or cross-tool production pipeline. External source revisions still need to be pinned and audited before vendoring.


## 2026-12-01 - Scene, asset, and Android debug verification

- Branch: work/scene-transaction-engine-v4.
- Previous verified HEAD: ddbb63a06a53e0ca4b5cfe51e6433be59dd34993; commits c64fd31, 065d4df, and ddbb63a were pushed to origin.
- Added OpenEXR validator hardening: duplicate channel names, pLinear/reserved channel flags, displayWindow extents, and a 268,435,456-pixel safety ceiling.
- Added Tests/exr-integrity-validator.test.mjs with binary fixture tests for valid scanline structure, non-zero data windows, channel sampling/types, malformed metadata, truncated payloads, and oversized dimensions.
- Full test suite: node --test --test-concurrency=1 Tests/*.test.mjs -> 187 passed, 0 failed, 0 skipped.
- Focused scene/GLB/EXR group: 50 passed, 0 failed. Browser Game API: 1 passed. Afterfall desktop/mobile browser acceptance: 1 passed. API domain and Godot adapter regressions: 7 passed.
- Use serial full-suite execution on this workstation. Parallel Playwright runs competed for the browser and caused intermittent timeouts; the serial suite passed.
- No standalone .exr assets exist in the repository. The new EXR tests generate binary fixtures; validation against actual Blender/Material Maker exports remains outstanding.
- Verified Android debug package: Android/Afterfall/build/Afterfall-debug.apk, package com.astragamestudio.afterfall, version 0.1.0, 16,925 bytes, SHA-256 84ABB7DA1B08062FC115F4BA7D58582799CFE27A8EB71D4C9F23154A2FA95B48. APK v1/v2/v3 signatures and zip alignment passed.
- APK is a native WebView wrapper around the Canvas 2D Afterfall alpha, not an Unreal build and not a release artifact. ADB reported no attached device on BLADE, so physical Android installation and runtime behavior remain unverified.
- The working tree still contains numerous pre-existing modified and untracked files. Preserve them; do not reset, clean, or blanket-stage them.

### Next action
Inspect the Android wrapper lifecycle and reproducible build process, then test on a physical Android device when ADB connectivity is available. Separately verify Unreal Engine 5 and Android toolchain availability; do not misrepresent the current Canvas 2D APK as the final Unreal-based commercial game.


## 2026-12-01 - RMX3710 debug APK transfer checkpoint

- Confirmed the connected Android Termux host reports model RMX3710.
- Transferred the verified debug APK to ~/storage/shared/Download/Afterfall-debug-0.1.0.apk.
- Recomputed SHA-256 on the phone; it exactly matches the Windows build: 84ABB7DA1B08062FC115F4BA7D58582799CFE27A8EB71D4C9F23154A2FA95B48.
- Invoked termux-open for the APK. Package installation is not confirmed: pm path com.astragamestudio.afterfall returned no installed package path at checkpoint time. User approval in Android's installer is still required.
- Windows host BLADE had approximately 0.12 GiB free RAM. An Android 36.1 emulator system image is present, but no AVD exists; emulator startup was deliberately avoided due to low free memory.
- UnrealEditor.exe was not found in the standard UE 5.4, 5.5, and 5.6 installation paths. This was not an exhaustive search of all drives.
- Next: complete user-approved APK installation on RMX3710 and verify app launch/touch/lifecycle. Keep the current WebView Canvas 2D alpha distinct from the final Unreal Engine commercial game.
