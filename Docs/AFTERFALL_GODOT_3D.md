# Afterfall 3D — Godot Production Track

## Decision

On 2026-12-01, Godot 4 was approved as the production engine for the Android-first Afterfall 3D track. The earlier Canvas 2D game remains available as the legacy browser alpha; it is not the new production runtime.

Engine pin: Godot 4.7.2 stable, official Windows x86_64 portable build.
Renderer: Compatibility / OpenGL 3.3 path for lower-end hardware.
Project: `Games/Afterfall3D/project.godot`.

## Current 3D playable-slice implementation

- A native Godot 4 project with a 3D main scene.
- Procedural low-poly sector: ground slab, ruined concrete walls, perimeter trees, lamps, atmospheric fog and directional lighting.
- Player: CharacterBody3D, capsule collision, directional movement, facing, health, invulnerability window and directional melee.
- Infected: CharacterBody3D enemies pursue the player, damage at close range, have health and emit defeat events.
- Survival loop: escalating waves, three enemies per wave, scrap pickups and health/scrap/wave HUD.
- Touch input: on-screen virtual joystick and strike control; keyboard support for development.
- All current geometry is procedural placeholder geometry. No production character meshes, rigged animations, authored environment art, VFX or sound have been added yet.

## Hardware constraints and runtime validation

The BLADE host reports 3.63 GB physical RAM, Intel Core i3-1315U and Intel UHD integrated graphics. Godot's official editor minimum is 4 GB RAM; recommended editor memory is 8 GB. The host is below the stated minimum and should not be treated as a comfortable 3D production workstation.

The official Godot 4.7.2 portable Windows build was downloaded from the official Godot GitHub release. Local archive SHA-256:
`731980F9608D61333E5BAF54A2EF17210ACC7A538446C0CB9969F002ACA1E953`.
This is the locally computed archive digest; it is not presented as a vendor-published checksum.

The Godot executable is stored outside the repository at:
`C:\Users\user2\Tools\Godot-4.7.2\Godot_v4.7.2-stable_win64.exe`.
A user environment override `ASTRA_GODOT_EXECUTABLE` points to that portable executable so the integration registry can discover it without changing PATH.

A headless editor/import validation was attempted, but the host was under severe memory pressure (reported free physical memory fell to approximately 20–80 MB). The process was stopped rather than allowing the workstation to become unresponsive. Therefore:
- Godot version execution is confirmed.
- The project files and API catalog have structural tests.
- Godot editor import, GDScript parsing, scene startup, rendering, Android export and device performance are **not yet verified**.

## Release status

This is an early 3D development slice, not a commercial release candidate. Production gates remain blocked until a real Godot project import/build is verified, the art and animation pipeline is delivered, gameplay is tested on a physical Android device, performance budgets are measured, and release/security/accessibility reviews pass.

## Next implementation priorities

1. Run a low-memory Godot headless import on a host with adequate free RAM and fix every parser/runtime error.
2. Replace placeholder player/infected capsules with original rigged low-poly models and locomotion/attack/hit/death animations.
3. Improve infected navigation around obstacles and implement hit reactions, attack telegraphs and combat feedback.
4. Add authored modular sector assets, collision/navigation, sound, VFX, settings and robust pause/resume.
5. Profile on target Android devices and introduce graphics-quality tiers.
6. Validate export templates, Android build/signing and physical-device install only after the native project runs reliably.


## Android export milestone — 2026-12-01

- Installed the official Godot 4.7.2 Android debug and release export templates outside the repository under the user Godot export-template directory. Both downloaded template APKs were checked against the SHA-256 digests published in the official Godot 4.7.2 GitHub release metadata.
- Configured the Godot Android SDK path to `C:\\Android\\Sdk` and retained the host's JDK 21. These are machine-local editor settings, not committed secrets.
- Added `Games/Afterfall3D/export_presets.cfg`: Android debug preset, ARM64-v8a only, package `com.astragamestudio.afterfall3d`, version `0.1.0`, immersive mode, and no Internet permission. The generated APK is ignored by Git under the project's build-output rules.
- Enabled ETC2/ASTC texture import in `project.godot`, required by Godot's Android exporter.
- Successful command: `Godot_v4.7.2-stable_win64.exe --headless --path . --export-debug Android build/android/Afterfall3D-debug.apk`.
- Output: `Games/Afterfall3D/build/android/Afterfall3D-debug.apk`, 28,962,753 bytes (27.62 MiB).
- SHA-256: `59A71F1029E21E6255D9234482541C9FFFB9A0129D2804C8FF46457A70CD3205`.
- APK metadata: package `com.astragamestudio.afterfall3d`, versionCode 1, versionName 0.1.0, min SDK 24, target SDK 36, ARM64-v8a, landscape orientation (`android:screenOrientation=0`).
- APK signature verified successfully with v2 and v3; zipalign verification passed. This is a debug-signed development build, not a Play Store release artifact.
- The export emitted a missing-project-icon warning; the APK still exported and verified. A project-specific icon should be supplied before release.
- No ADB device was connected during validation. Installation, first launch, GPU compatibility, touch input, lifecycle, frame pacing, thermals, memory use and battery consumption remain unverified on physical Android hardware.
- The earlier hardware note remains applicable: BLADE has limited RAM and integrated graphics; this successful headless export does not establish that it is a suitable editor workstation or that the game meets target-device performance budgets.

## Synchronized branch verification — 2026-12-01

- BLADE was fast-forwarded to the GitHub branch before local work was replayed; no remote commits were overwritten.
- Godot 4.7.2 headless editor scan/export completed. All 16 native Godot runtime test scripts passed sequentially, including the water-contact registry, overlapping-volume swim/dive/oxygen integration, weapon hitscan impact effect, streamed roads, terrain, landmarks, river and vehicle tests.
- Main scene smoke test: `--headless --path Games/Afterfall3D --quit-after 120`; exit code 0 with no script/runtime errors.
- Focused Node regression suite: 35/35 passed, including project inventory, world streaming, water lifecycle, traversal, road network and progression checks.
- Android debug export preset: ARM64-v8a, package `com.astragamestudio.afterfall3d`, versionCode 2, versionName `0.3.0-alpha`, min SDK 24, target SDK 36, immersive mode, Internet permission disabled.
- Rebuilt artifact: `Games/Afterfall3D/build/android/Afterfall3D-debug.apk`; 29,017,757 bytes.
- SHA-256: `ED2958204D0806EEE4BB30AB45E305CB526FEC5EC93AA3D892A79AF118CD8F0B`.
- APK signature verification passed (v2 and v3); zipalign verification passed. `aapt dump badging` confirmed package/version/SDK/ARM64 metadata.
- Export still reports a missing project icon. Add a production project icon before release.
- ADB reported no connected Android devices. Installation, launch, touch, lifecycle, GPU compatibility, memory, thermal, battery and frame-pacing behavior remain unverified on a physical phone.