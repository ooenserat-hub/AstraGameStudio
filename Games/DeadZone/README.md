# DEAD ZONE

Standalone third-person zombie survival project for AstraGameStudio.

## Open in Godot
Open this folder as a project:
`Games/DeadZone/project.godot`

Engine target: Godot 4.7.2, GL Compatibility renderer.

## Current implementation
- Independent project folder, project identity, Android package ID and export preset.
- Close follow camera behind the survivor, 2.65 m vertical offset, 5.25 m rear offset, upper-torso look target and 62آ° FOV.
- Existing character rig, animation, zombie pursuit/combat, survival, weapons, pickups, vehicle and touch-control systems are carried into this isolated project copy as a working gameplay base.
- CC0 character and animation asset packs are included with their license files.

## Controls
Desktop controls are inherited from the gameplay base: WASD/arrows to move, Shift to sprint, mouse/keyboard combat and interaction bindings shown in the in-game HUD.

## Honest status
This is an isolated playable prototype foundation, not a finished commercial release. Android export and real-device performance have not yet been validated. Character art still needs a distinct DEAD ZONE visual pass; the current bundled character models are licensed CC0 base assets.

## Project separation
`Games/Afterfall3D/` remains a separate project. Do not copy changes back or replace its files. This project is maintained on the dedicated `feature/dead-zone-third-person-prototype` branch. It has not been merged into `main`.
