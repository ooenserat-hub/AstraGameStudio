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
