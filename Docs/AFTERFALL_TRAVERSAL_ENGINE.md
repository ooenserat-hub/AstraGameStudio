# AFTERFALL — Traversal Engine

**Status:** First integrated gameplay implementation; requires Godot runtime validation and animation/art refinement.

## Runtime ownership

`scripts/traversal_engine.gd` is a stateful movement controller owned by `AfterfallPlayer`. It does not replace CharacterBody3D collision or the existing movement controller. It supplies traversal velocity and state while the player remains responsible for `move_and_slide()`.

States:
- GROUND — normal player controller.
- CLIMB — wall-normal attachment and vertical/lateral movement.
- RAPPEL — controlled rope descent with a maximum descent distance.
- FAST_ROPE — accelerated vertical insertion from a marked anchor.
- ZIPLINE — interpolated travel between two validated endpoints.
- PARACHUTE — limited horizontal steering and capped descent speed.
- SWIM — surface buoyancy, horizontal movement and oxygen recovery.
- DIVE — underwater movement and finite oxygen.

## Controls

| Input | Action |
|---|---|
| WASD / left stick | Move; climb movement is vertical/lateral |
| Space / mobile JUMP | Jump |
| X / mobile CLIMB | Attach to a tagged traversal anchor or detach |
| C / mobile DOWN | Faster rappel descent |
| V | Dive while in a water volume |
| P / mobile JUMP | Jump while grounded; deploy parachute while falling |

Melee is now J on keyboard; the mobile HIT button is unchanged.

## Anchor contract

The player casts a short forward physics ray when traversal interaction is requested. World objects opt into a capability by joining one of these groups:

- `climbable`
- `rappel_anchor`
- `fast_rope_anchor`
- `zipline_anchor`

Zipline anchors carry a `zipline_end` Vector3 metadata value in world coordinates. The sample ruins include climbable walls, a rappel surface, a fast-rope marker and one zipline route. This is a functional test fixture, not final authored level design.

## Water contract

The region streamer creates an Area3D water volume alongside eligible river, lake, wetland and delta visual surfaces. Enter/exit events call the player water-contact API. The player reference-counts overlapping water volumes so adjacent streamed volumes do not prematurely end a swim state.

Oxygen decreases while diving and recovers while at the surface. At zero oxygen the engine forces a return toward the surface and emits a warning signal.

## Physics and safety requirements

- The engine sets velocity; the player still performs collision movement.
- Every traversal mode has a detach/exit path.
- Zipline endpoints are checked for a minimum separation.
- Rope modes enforce a maximum descent distance.
- Parachute deployment is rejected while grounded or while rising.
- Oxygen is finite; underwater travel is not unlimited.
- Water volumes are areas, not replacement ground collision.

## Validation

- Node tests verify the manifest, state APIs, player wiring, touch action mapping, water areas and anchor groups.
- `tests/traversal_engine_test.gd` is a Godot SceneTree runtime test for climb, zipline, parachute, swim/dive and fast-rope state transitions.
- A Godot 4.7.2 executable was not found on the connected Windows device during this implementation pass. Therefore the GDScript runtime test and Android build remain pending; passing Node source-contract tests is not a substitute for a Godot parse/run test.
