# DEAD ZONE — Master Specification

## Product identity
- Standalone Android-first 3D zombie survival game inside AstraGameStudio.
- Project path: `Games/DeadZone/`.
- Independent project configuration, scenes, scripts, assets and save namespace.
- `Games/Afterfall3D/` is a separate project and must not be edited by DEAD ZONE work.

## Camera and scale contract
- Default gameplay is close third-person, behind-the-character framing comparable to GTA/Fortnite.
- The survivor remains a clearly readable, near-full-body subject during ordinary ground movement.
- Camera target is upper-torso height, not the ground or a distant overhead point.
- Initial follow offset: 2.65 m high and 5.25 m behind; smooth exponential follow; 62-degree FOV.
- No aerial/top-down camera while walking. Elevated or aircraft cameras are allowed only when gameplay physically puts the player there.
- Zombies retain human-scale proportions and remain readable at 1–20 m through appropriate LOD and camera framing.

## Gameplay foundation
- Third-person movement, sprint, melee and ranged combat.
- Zombie archetypes with pursuit, obstacle steering, attack wind-up, hit response and death lifecycle.
- Survival status, pickups, weapons, vehicle interaction and wave progression.
- Android touch controls and desktop keyboard/mouse controls.

## Asset and licensing policy
- The copied KinemIQ mannequin/animation pack is CC0-1.0 as declared by its included README.
- Other bundled third-party assets retain their original license notices and attribution requirements.
- Do not claim an asset is original or commercially cleared without checking its exact license.

## Quality gates
1. Godot headless project import with zero script/parse errors.
2. Headless scene startup and clean exit.
3. Verify camera target height, follow distance and FOV in source.
4. Focused gameplay tests for movement, zombie pursuit, attacks and death.
5. Android export validation and on-device testing before claiming mobile readiness.

## Separation and safety rules
- Do not edit, delete, rename or replace `Games/Afterfall3D/` as part of DEAD ZONE work.
- Do not commit, push, merge or publish without explicit approval.
- Preserve existing unrelated working-tree changes.
