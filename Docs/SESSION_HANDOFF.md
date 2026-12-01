
## 2026-11-30 â€” Open-source integration registry and UI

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

## 2026-12-01 - Afterfall Android diagnostic build 0.1.1

- Rebuilt the Android WebView wrapper as package `com.astragamestudio.afterfall`, versionName `0.1.1`, versionCode `2` (upgrade identity increments from 0.1.0/code 1).
- Added guarded startup diagnostics, persistent app-private startup log, WebView main-frame load error reporting, renderer-process exit reporting, JavaScript console forwarding, post-load JavaScript error/unhandled-rejection hooks, and lifecycle forwarding/cleanup.
- Offline security posture retained: no manifest permissions; network loads blocked; universal/file-URL cross-origin access disabled; mixed content blocked.
- Build command: `powershell -NoProfile -ExecutionPolicy Bypass -File Android/Afterfall/build-debug.ps1`.
- Build result: success. APK size 21,021 bytes; SHA-256 `F2990BB7748FDADEB821EDD1763EA2AD0CE3D96C3783E1389F439E5998D69108`.
- APK signature verification: v1/v2/v3 passed; zipalign verification passed. `aapt dump badging` confirmed package, versionCode 2, versionName 0.1.1, minSdk 23, targetSdk 35.
- Compared original 0.1.0 and diagnostic 0.1.1 signing certificate SHA-256; both are `bd23370ba8f4b6210b9cc77511f582941f213e4a9c7122dee4a09305b5081fef`, so the new APK is signature-compatible as an in-place update.
- Added `Tests/afterfall-android-wrapper.test.mjs`: 4 passed, 0 failed. These are static wrapper/security/lifecycle checks, not physical-device runtime tests.
- Copied the new APK to RMX3710 `/sdcard/Download/Afterfall-debug-diagnostic-0.1.1.apk`; phone SHA-256 exactly matches the build.
- Installation/update and runtime launch remain UNVERIFIED. Termux package-manager queries do not establish package presence; user must approve Android's installer and launch the updated app. No crash cause is claimed yet.
- No source commit or push made in this checkpoint. Existing modified/untracked worktree files were preserved; generated `Android/Afterfall/build/` artifacts remain ignored.

### Next action
Open the transferred 0.1.1 APK installer on RMX3710, approve the compatible update, launch Afterfall, and retrieve `afterfall-startup.log` or the on-screen diagnostic if it still fails. Then fix the evidence-backed cause and test gameplay/touch/lifecycle on-device. Keep the Canvas 2D/WebView alpha distinct from the Unreal Engine 5 commercial target.

## 2026-12-01 Afterfall startup crash resolved at packaging level
Screenshot identified `NoClassDefFoundError` for `MainActivity$GameDiagnostics`. Confirmed build defect: D8 received only the outer `MainActivity.class` despite javac producing nested/anonymous class files. Build script now passes all recursively discovered `.class` files to D8. New APK is 0.1.2 / versionCode 3, SHA-256 `3D1CA82172B52452E4E8352467896644A89E0C6483814D064D511C95267F1FFE`, 25,117 bytes. `dexdump` confirms `MainActivity$GameDiagnostics` is inside `classes.dex`; signing and alignment pass; static wrapper tests 4/4 pass. Still needs transfer/install/launch on RMX3710; do not claim device fix verified until opened successfully. No commit/push.


## 2026-12-01 — GitHub engineering resumed (APK work deferred)

- User explicitly directed that work remain on GitHub and Android APK troubleshooting be deferred.
- Confirmed local branch `work/scene-transaction-engine-v4` at `f465269e3804d5a8236efee5b36f00fd7e9b9340`, tracking `origin` with no ahead/behind commits before this work.
- Full serial test suite: `node --test --test-concurrency=1 Tests/*.test.mjs` — 191 passed, 0 failed, 0 skipped; duration 109.4 seconds.
- Current worktree contains broad platform/game/asset-pipeline changes. Android/Afterfall wrapper sources and APK diagnostic test remain excluded from this publication batch.
- Next: continue Afterfall gameplay and durable progression work on GitHub; defer APK transfer, installation, and device validation.

## 2026-12-01 â€” Afterfall v0.2.0 local progression
- Added schema-v1 local progress persistence with schema-v0 migration, numeric bounds, defensive parsing, and graceful handling of disabled/quota-limited storage.
- UI career strip shows best wave, run count, best score, and save availability. The save remains local; no account/network sync is implemented.
- Browser E2E now finishes a run and asserts saved progression on desktop and mobile. Five additional unit tests cover save-store behavior.
- Browser game version 0.2.0; Android wrapper/APK intentionally untouched.
- Full serial suite: 196 passed, 0 failed, 0 skipped; duration 113.5 seconds.
- Next GitHub milestone: implement inventory and crafting, then mission/objective progression.


## 2026-12-01 â€” Afterfall v0.2.0 local progression
- Added schema-v1 local progress persistence with schema-v0 migration, numeric bounds, defensive parsing, and graceful handling of disabled/quota-limited storage.
- UI career strip shows best wave, run count, best score, and save availability. The save remains local; no account/network sync is implemented.
- Browser E2E now finishes a run and asserts saved progression on desktop and mobile. Five additional unit tests cover save-store behavior.
- Browser game version 0.2.0; Android wrapper/APK intentionally untouched.
- Full serial suite: 196 passed, 0 failed, 0 skipped; duration 113.5 seconds.
- Next GitHub milestone: implement inventory and crafting, then mission/objective progression.
