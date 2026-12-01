# AFTERFALL — Production Character Asset Pipeline

## Production routing

CharacterFactory.build_hero_model() and build_enemy_model() now route through AfterfallCharacterAssetAdapter. The old procedural builder remains available as an explicit fallback when a rigged asset cannot be loaded or fails its skeleton contract.

The live roster currently has eight hero profiles and eight infected profiles. The free Quaternius Standard pack provides two actual base meshes (male and female); the roster differentiates them through gender assignment, bone-attached gear, infected claws/eyes/lesions, and role-specific silhouette scaling. These are sixteen configured character profiles, not sixteen unique sculpted source meshes. Additional original meshes are still required for a truly broad commercial character roster.

## Skeleton and animation contract

- Base models: Superhero_Male_FullBody.gltf (14,318 triangles) and Superhero_Female_FullBody.gltf (15,060 triangles)
- Each source model contains 3 mesh nodes, 3 surfaces and 3 materials at 1.0 scale
- Skeleton: 65 named bones
- Animation sources: Quaternius UAL1 Standard and UAL2 Standard, in-place / no-root-motion
- Clips: 43 UAL1 + 43 UAL2 = 86 total
- Runtime animation resources: UAL1_AnimationLibrary.tres and UAL2_AnimationLibrary.tres
- Target path contract: Armature/Skeleton3D:<bone_name>
- The animation library is validated against every transform track before the character is accepted. A missing bone or missing required clip rejects the rigged path and invokes the procedural fallback.

The two source animation libraries are shared between character instances. One-shot clips are duplicated into a small per-character once library so playback never mutates shared loop modes. Each character gets its own AnimationPlayer and AfterfallRiggedCharacterAnimator controller.

## Gameplay mappings

Hero:
- Idle: Idle_Loop
- Move: Jog_Fwd_Loop
- Attack: Punch_Jab
- Fire: Pistol_Shoot
- Reload: Pistol_Reload
- Hurt: UAL2 Hit_Knockback
- Death: Death01

Infected:
- Idle: UAL2 Zombie_Idle_Loop
- Move: UAL2 Zombie_Walk_Fwd_Loop
- Attack: UAL2 Zombie_Scratch
- Hurt: UAL2 Hit_Knockback
- Death: Death01

Traversal:
- Climb: UAL2 ClimbUp_1m (one-shot, automatically returns to locomotion)
- Swim and dive: Swim_Fwd_Loop
- Slide: UAL2 Slide_Loop
- Rappel, zipline and parachute remain unsupported until appropriate authored clips are provided.

The death cleanup watchdog now derives its minimum delay from the active backend's actual death clip duration plus a safety margin. It no longer assumes that every character dies within the old procedural animation timing.

## Visual differentiation

Hero profiles use male/female base meshes and modular BoneAttachment3D gear on the chest, shoulders, head, forearm or back. Infected profiles use two base mesh variants with animated red eye geometry, chest lesions, claws, role-dependent scaling, brute shoulder plates, matriarch horns and wraith face veil.

Gear is attached to named bones, not to world-space positions, so it follows the rig. Body material palettes are duplicated per character and tint the source texture non-destructively; shared imported materials are never mutated. Infection details are separate meshes with owned materials.

## Acceptance coverage

tests/character_asset_adapter_test.gd creates all eight hero and eight infected profiles and verifies:
- the production roster resolves to rigged assets rather than the procedural fallback
- both male and female base meshes are represented
- all instances satisfy the 65-bone skeleton contract
- all 86 UAL1 + UAL2 animations are installed
- all 4,645 transform tracks map to the 65-bone target skeleton
- seven one-shot clips are isolated per character without mutating the shared source libraries
- locomotion, attack, firearm, reload and death clips are available for the relevant faction
- the authored animation actually changes a target skeleton bone pose

tests/rigged_character_animator_test.gd verifies the original KinemIQ retarget path and legacy Animator API remain compatible. tests/infected_death_lifecycle_test.gd verifies the real death clip is allowed to play before corpse cleanup.

## Known limitations

1. There are two source body meshes, not sixteen unique sculpted bodies. The roster differentiates them through gender assignment, profile-specific palette tints, modular gear and infected silhouettes; expanding the actual mesh library remains a production requirement.
2. UAL2 provides zombie scratch and climb; rappel, zipline and parachute remain unsupported.
3. Headless tests validate resource binding, one-shot lifecycle and bone-pose changes; they do not replace visual review in the Android renderer or a real-device playtest.
## Animation resource isolation

The base UAL1 and UAL2 AnimationLibrary resources remain shared and immutable at runtime. Each character receives a small once library containing duplicated, non-looping copies of its attack/fire/reload/hurt/death/climb clips. This avoids per-character duplication of both complete libraries and prevents one actor changing a shared Animation.loop_mode for every other actor.
