# AFTERFALL — Weapons and Mobile Aim System

## Implemented weapon vertical slice
- Weapon catalog: service pistol, patrol rifle, pump shotgun, bolt-action rifle.
- Magazine/reserve ammunition, reload timer, unlock state and equipped weapon.
- Hitscan firing through Godot physics ray queries.
- Per-weapon damage, range, fire interval, magazine capacity, reload time, spread and pellet count.
- Semi-automatic pistol, shotgun and sniper; automatic patrol rifle.
- Weapon switching, ammunition replenishment and field unlock APIs.
- Procedural low-poly weapon blockout; functional placeholder, not final art.
- Touch FIRE, RELOAD and SWAP controls; HUD ammunition and reload state.
- World pickups for shotgun, sniper rifle, rifle ammunition and pistol ammunition.

## Mobile aim and firing direction
- Added an independent right-side virtual aim stick. The left movement joystick remains independently owned.
- Touch finger ownership is tracked separately for movement, aim and action buttons; releasing the aim finger clears all four aim actions.
- Aim input has a deadzone and normalized diagonal movement to reduce drift and inconsistent sensitivity.
- Screen-space aim is converted to the camera's flattened world-space right/forward axes.
- Weapon fire now uses the camera-relative aim direction when the aim stick is active.
- With no active aim input, firing falls back to the player's movement-facing direction.
- Melee targeting remains tied to movement-facing direction; aiming does not silently redirect melee attacks.
- Added a pure aim-controller test for deadzone, normalization, camera-relative mapping and safe fallback behavior.

## Combat feedback
- Weapon-model recoil kick with time-based recovery.
- Short muzzle flash using a transient OmniLight3D.
- Separate fire and reload arm poses in the shared character animator.
- Transient impact mesh and short-lived point light at each confirmed physics-ray surface hit.
- Confirmed-hit marker only when a ray actually damages an infected.
- Confirmed infected hits spawn a short-lived emissive impact spark and local light pulse; misses do not spawn impact feedback.
- Shotgun pellet spread includes horizontal and vertical variation; it remains an approximation, not a ballistic simulation.

## Controls
- Keyboard: K or mouse-left fire, Q reload, E next weapon, Z previous weapon.
- Android touch: left movement stick; independent right-side AIM stick; FIRE, RELOAD, SWAP and existing survival/action controls.
- Existing SPACE melee, movement, sprint, food and water controls remain.
- Desktop aiming without the touch stick continues to use movement-facing fallback; mouse cursor ray aiming is not implemented.

## Verification status
- Godot 4.7.2 runtime: 16/16 native test scripts passed sequentially on BLADE.
- Weapon hitscan integration passed with the impact effect attached to the active world even when the test scene has no `current_scene`.
- Focused Node regression suite: 35/35 passed, including combat feedback and water lifecycle contracts.
- Main-scene headless smoke test completed 120 frames with exit code 0 and no runtime errors.
- Android debug APK exported as version 0.3.0-alpha (versionCode 2), ARM64-v8a, min SDK 24 / target SDK 36; signature and zip alignment verified.
- Physical Android installation, touch behavior and sustained-fire VFX performance remain unverified because ADB had no connected device.## Known limitations — not complete
- Weapon meshes are primitive blockouts, not final realistic weapon models.
- No final weapon audio, shell ejection, camera recoil, bullet drop, penetration or projectile simulation.
- No aim-assist, dynamic reticle, or mouse-cursor world ray aiming.
- The hit marker is feedback, not a full aiming reticle.
- Reload/fire poses are short procedural arm rotations, not authored skeletal animations.
- No weapon durability, attachments, crafting or weapon maintenance.
- Pickups are fixed world placements; no randomized loot tables, container search, or respawn logic.

## Next engineering priorities
1. Verify touch aim and independent movement on a real Android device, then tune layout/sensitivity from device results.
2. Add weapon audio and shell ejection; profile transient impact VFX under sustained automatic fire on Android.
3. Replace blockout meshes and procedural poses with production assets and rigged animations.
4. Add melee weapon variants, defensive equipment and inventory/loot integration.
5. Start vehicle engineering only after combat passes on-device testing.
