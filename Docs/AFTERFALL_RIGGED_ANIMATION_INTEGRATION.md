# AFTERFALL — Rigged Animation Integration Record

## Scope

This change establishes a tested retargeting path for the KinemIQ CC0 humanoid animation pack in Godot 4.7.2. It does **not** switch the live player or infected character factory to the mannequin. Existing procedural characters and their `Animator` interface remain untouched until production-ready hero and infected meshes are selected and validated.

## Source asset

- Pack: KinemIQ Free Game Animations v1.0
- Repository: https://github.com/Kinemiq/free-game-animations
- License: CC0 1.0 Universal; commercial use permitted under the source pack's stated terms
- Local root: `Games/Afterfall3D/assets/third_party/kinemiq_cc0/`
- Source archive SHA-256: `64CA5AB4A92C9DA079C5E88CA509391B0A58A24CCF2A1307B16E2F0FC6B23FFC`
- Attribution/source note and the included license statement are retained in `README.txt`.

## Verified rig contract

- `KinemIQ_Mannequin.glb` imports as a Godot `PackedScene`.
- Imported mannequin exposes one `Skeleton3D` with 66 bones and an `AnimationPlayer`.
- Each standalone animation GLB imports as a scene with an `AnimationPlayer`; its tracks target the same named humanoid joints, but the source track paths are Node3D hierarchy paths while the mannequin uses Skeleton3D bone tracks.
- Directly copying animation resources therefore does not work. The retargeter rewrites each transform track to the mannequin's `Skeleton3D:bone_name` path.
- A runtime playback probe confirmed that the retargeted `Walk_forwards` clip changes the mannequin pelvis pose.

## Implemented adapter

`scripts/rigged_animation_retargeter.gd` provides `AfterfallAnimationRetargeter.install_all_clips()`:

1. Finds the target skeleton track prefix from the mannequin's embedded animation.
2. Loads each GLB animation scene and extracts its `Animation` resource.
3. Validates transform track type and target bone existence.
4. Rewrites each track path to the target Skeleton3D bone property.
5. Installs the retargeted clip into the mannequin's default `AnimationLibrary`.

The operation is safe to repeat: clip names are replaced rather than duplicated. Missing bones, unsupported tracks, and import failures are returned as explicit failures.

## Test evidence

`tests/rigged_animation_retargeter_test.gd` validates:

- 66-bone mannequin rig loads.
- All 35 source clips retarget successfully.
- 1,769 animation tracks map to existing target bones.
- A retargeted walk clip changes the pelvis pose during playback.
- Reinstalling the library does not duplicate clip names.

Run with:

```powershell
& 'C:\Users\user2\Tools\Godot-4.7.2\Godot_v4.7.2-stable_win64.exe' --headless --path 'C:\Users\user2\AstraGameStudio\Games\Afterfall3D' --script 'res://tests/rigged_animation_retargeter_test.gd'
```

## Not yet approved for production gameplay

- The mannequin is a rig/animation integration reference, not the final premium hero or infected roster.
- The retargeter is not yet wired into `character_factory.gd`, `player.gd`, or `infected.gd`.
- Gameplay state-to-clip selection, cross-fades, root-motion policy, weapon grip alignment, hitbox timing, and Android GPU/performance validation remain open.
- The existing procedural factory and its public methods remain the fallback and active gameplay path.

## Next production gate

Select and validate distinct CC0/free hero and infected meshes on the same 66-bone skeleton contract, then build a rigged animator that preserves `set_moving()`, `set_traversal_pose()`, and `play_action()` before enabling the new path for gameplay.
## Gameplay animator adapter (follow-up)

`scripts/rigged_character_animator.gd` now provides the rigged animation state controller. It selects hero/infected locomotion, supported melee/hit/death actions, and the climb traversal clip. Unsupported firearm actions (`fire`, `reload`) and unsupported traversal clips (rappel, zipline, parachute, swim, dive) are explicitly rejected instead of being represented by incorrect animations.

`scripts/character_animator.gd` retains its existing public methods and procedural implementation. It can now accept an optional rigged backend through `configure_rigged(AnimationPlayer, Skeleton3D, infected_profile)`. When configured, the old `Animator` interface delegates movement, traversal and actions to the rigged controller; when not configured, the procedural path remains unchanged. This creates a controlled migration seam without switching the current roster to one generic mannequin.

`tests/rigged_character_animator_test.gd` checks hero and infected animation selection, unsupported-action rejection, animation-finished handoff to traversal, the legacy Animator delegation path, and the unchanged procedural factory fallback.

## Action completion and infected death lifecycle

The shared Animator contract now exposes action_finished(action). The procedural backend emits it when a timed action reaches its end; the rigged backend forwards the AnimationPlayer.animation_finished event for the active action. The legacy Animator adapter forwards the same signal so gameplay code does not need to know which animation backend is active.

infected.gd uses this completion contract for death:
- A lethal hit enters a terminal dead state and clears pending attack/windup state.
- The infected actor is removed from the live combat target group and its collision layers, masks and hitboxes are disabled immediately.
- The death action is allowed to finish while the corpse remains visible.
- The corpse is freed on the death action completion signal. A configurable 2.25-second watchdog prevents a missing or broken animation event from leaking corpses indefinitely.

tests/infected_death_lifecycle_test.gd validates target removal, physics isolation, hitbox disablement, visible death playback and cleanup. tests/rigged_character_animator_test.gd validates action completion events from both the rigged controller and the legacy adapter.

The watchdog is a safety bound, not a substitute for a correctly authored death clip. Production character assets must still be validated for death animation duration and skeleton compatibility before being enabled in the live roster.
