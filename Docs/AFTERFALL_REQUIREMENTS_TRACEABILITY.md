# AFTERFALL — Requirements Traceability & Delivery Gates

**Purpose:** Prevent prompt requirements from being silently omitted. This is an engineering status register, not evidence that listed systems are complete.
**Branch:** `feature/afterfall-global-open-world`
**Last audited:** 2026-12-01
**Rule:** A feature is not COMPLETE because it appears in a manifest, document, class name, placeholder mesh, or isolated unit test. COMPLETE requires runtime integration, regression coverage, Android verification where applicable, and evidence recorded below.

## Status vocabulary
- **IMPLEMENTED — VERIFIED:** Runtime behavior exists and its stated tests passed.
- **PARTIAL:** A working slice exists, but one or more required behaviors, content, integration, or platform gates are missing.
- **PLANNED:** Requirement is specified but no meaningful runtime implementation is present.
- **BLOCKED:** Cannot be verified until a dependency or environment issue is resolved.
- **NOT VERIFIED:** Code may exist, but no trustworthy test evidence is available.

## 1. Connected world and geography

| Requirement | Current evidence | Status | Remaining acceptance work |
|---|---|---|---|
| Deterministic streamed region grid | `world_region_streamer.gd`, streamer tests | PARTIAL | World-level graph, neighbor/link validation, repeated load/unload leak tests, persisted region state |
| Continuous terrain across region borders | Shared world-coordinate height sampling and continuity tests | IMPLEMENTED — VERIFIED for tested seams | Extend coverage to negative coordinates, corners, mixed biome transitions and long-distance travel |
| Mountains, ridges and valleys | Procedural noise/ridge/valley height field | PARTIAL | Distinct authored landform profiles, cliffs, plateaus, ravines, canyons, dunes, badlands, volcanic fields, islands and caves |
| Plains, grasslands and forests | Biome selection and placeholder features | PARTIAL | Distinct biome material/shape profiles, density rules, transitions and authored set dressing |
| Rivers, streams, lakes and waterfalls | Curved deterministic river mesh follows a shared world-coordinate centerline across streamed cells; riverbed is lowered, per-segment Area3D volumes trigger swim/dive, adjacent-cell seam tested | PARTIAL | Authored tributaries/branching, accurate bank/shore collision, water flow/current visuals, lake placement/shoreline, waterfalls, underwater rendering and streaming unload/re-entry edge tests |
| Ocean, coast, reefs and underwater caves | Catalog entries only | PLANNED | Connected water topology, buoyancy, underwater visibility, oxygen, marine ecology and vehicle support |
| Desert, oasis and arid regions | Biome labels and early terrain selection | PARTIAL | Dunes, rock strata, heat exposure, sand traversal, oasis water/resource logic |
| Snow, glacier, arctic and blizzard | Biome labels only; no complete climate gameplay verified | PLANNED | Snow surfaces, cold exposure, visibility, ice friction, blizzard navigation and shelter gameplay |
| Volcanic/geothermal regions | Manifest definitions only | PLANNED | Lava/geothermal hazards, heat zones, ash/weather, safe paths and environmental damage |
| Cities and archaeological locations | Five low-poly landmark blockouts (Petra, Giza, Paris, London, Rome) with collision | PARTIAL | Full districts, streets, interiors, rooftops, tunnels, cultural review, navigation and mission integration |
| Global scale and many stages | Nine macro-region definitions and mission ID labels | PARTIAL | Actual connected playable cells, stage/mission definitions, objectives, rewards, save/load and progression |

## 2. Ecology and environment

| Requirement | Current evidence | Status | Remaining acceptance work |
|---|---|---|---|
| Trees, grass and basic flora | Low-cost procedural props | PARTIAL | Species catalog, biome density, collision policy, LOD and harvesting |
| Flowers and roses | Static placeholder flowers | PARTIAL | Species variety, seasonal lifecycle, interaction and resource rules |
| Medicinal/toxic plants, fungi and moss | Manifest labels only | PLANNED | Identification, collection, crafting, toxicity/medical effects and respawn |
| Frogs | Static habitat-gated props | PARTIAL | Animated behavior, sound, time/weather response and population rules |
| Birds, insects, butterflies and fish | Catalog labels only | PLANNED | Species behaviors, animation, spawning, sound, habitat and performance budgets |
| Larger wildlife | Profile labels only | PLANNED | AI, navigation, threat/flight/feeding behaviors, tracking and hunting rules |
| Weather, time and seasons | No complete integrated simulation verified | PLANNED | Day/night, rain, wind, snow, storms, seasonal changes and survival interactions |

## 3. Survival, combat and weapons

| Requirement | Current evidence | Status | Remaining acceptance work |
|---|---|---|---|
| Health, food, water, stamina and basic survival | Existing survival engine and tests | PARTIAL | Full balancing, environmental effects, save/load, UI and mobile playtest |
| Weapon catalog | Pistol, patrol rifle, shotgun, bolt-action rifle | PARTIAL | Melee weapon variants, defensive equipment, progression and loot tables |
| Fire, reload, ammo and switching | Runtime weapon system and tests | IMPLEMENTED — VERIFIED for current slice | Edge cases: empty magazine, interrupted reload, switching during reload, reserve caps and persistence |
| Mobile aiming and multi-touch | Independent movement/aim controls | PARTIAL | Real-device multi-touch, safe-area, sensitivity, camera and orientation tests |
| Hitscan damage and impact feedback | Physics ray queries, infected damage integration, transient impact mesh/light and confirmed-hit marker; weapon integration test passed in Godot 4.7.2 | PARTIAL — tested lane verified | Cover/material rules, head/body zones, range falloff, deterministic spread and sustained-fire VFX performance |
| Projectile ballistics | No projectile simulation confirmed | PLANNED | Velocity, gravity, drag, collision, damage transfer and deterministic tests |
| Penetration and ricochet | Not implemented | PLANNED | Material penetration budgets, energy loss, ricochet angles and abuse/performance limits |
| Recoil and weapon handling | Procedural visual recoil | PARTIAL | Camera recoil, per-weapon handling, aim sway, movement penalties and tuning |
| Audio and animation | Procedural arm poses, muzzle flash, transient surface-impact mesh/light and hit marker | PARTIAL | Licensed/original weapon audio, shell ejection, authored animations, hit/death reactions and Android VFX profiling |
| Attachments, durability and maintenance | Not implemented | PLANNED | Attachment compatibility, stat modifiers, wear, repair and save/load |
| Loot and pickup ecosystem | Fixed pickup locations | PARTIAL | Containers, randomized tables, rarity, respawn, world persistence and inventory UI |
| Combat AI and encounter variety | Basic infected pursuit/combat | PARTIAL | Navigation around obstacles, archetype behaviors, telegraphs, squad logic and encounter director |

## 4. Traversal and vehicles

| Requirement | Current evidence | Status | Remaining acceptance work |
|---|---|---|---|
| Climbing/rappelling/zipline/parachute/fast-rope/swim/dive states | Traversal state machine and unit test | PARTIAL | Real level geometry, animations, anchors, failure recovery, stamina/oxygen UI and repeatable in-world QA |
| Parkour and vaulting | Manifest labels; complete runtime not verified | PLANNED | Detection, mantle/vault motion, collision handling and tests |
| Ground vehicles | One spawned arcade utility vehicle | PARTIAL | Wheel visuals/rotation, suspension, damage, fuel, drivetrain, audio, mobile driving UX, traffic and persistence |
| Water vehicles | No runtime vehicle verified | PLANNED | Boat controller, buoyancy, waves, water entry/exit, damage, fuel and tests |
| Air vehicles | No runtime vehicle verified | PLANNED | Flight controller, takeoff/landing, controls, damage, fuel and tests |
| Vehicle garages and persistence | Not implemented | PLANNED | Ownership, storage, repairs, upgrades and save/load |

## 5. Production, Android and release quality

| Requirement | Current evidence | Status | Remaining acceptance work |
|---|---|---|---|
| Godot project and Android export configuration | Godot 4.7.2 headless scan and ARM64 Android debug export succeeded; APK signature and zipalign verified | PARTIAL | Add project icon, reproduce from clean checkout and verify installation on physical Android hardware |
| Automated Godot tests | 16/16 native Godot runtime test scripts passed sequentially on BLADE, including water overlap/dive/oxygen, weapons, roads, terrain, landmarks, river and vehicle | PARTIAL | Add negative-coordinate/corner/stream-unload water cases and platform-specific tests; preserve CI evidence |
| Node.js integration tests | 35/35 focused Afterfall Node tests passed; full repository test suite not run | PARTIAL | Run full project suite when appropriate and retain per-test CI evidence |
| Android install and runtime | APK export/signature/alignment verified; ADB found no connected device | BLOCKED / NOT VERIFIED | Install, launch, input, lifecycle, graphics, memory, thermal and FPS tests on physical Android hardware |
| Performance budgets | Streaming/LOD design exists | NOT VERIFIED | Measure frame time, memory, draw calls, physics and loading on target Android tiers |
| Asset licensing/provenance | Policy specified in manifest/docs | PARTIAL | Asset-by-asset source/license register and release audit |
| Missions and campaign progression | Mission identifiers in manifest | PLANNED | Actual mission data, objective runtime, completion, rewards, branching and persistence |
| Save/load and region persistence | Architecture intent only | PLANNED | Versioned save schema, migrations, corruption recovery and regression tests |

## 6. Delivery discipline — mandatory for every future change

1. Read the applicable user requirements and current repository state before editing.
2. Convert every requirement into a traceable row with owner files, implementation, tests and status.
3. Inspect `git status` and diffs first. Never overwrite, stage or commit unrelated user modifications.
4. Implement runtime behavior, not just manifests, placeholder classes or documentation.
5. Add tests for success, failure, boundary, lifecycle and regression cases.
6. Run tests sequentially on this constrained host; do not launch parallel Godot editor/test processes.
7. Record exact commands, exit codes, test counts and known limitations.
8. Update this register only when evidence changes. Never promote a status based on intention.
9. Commit only explicitly selected files. Review staged diff before commit.
10. Push only the intended branch after tests pass; never merge a PR or change the default branch without approval.
11. Never claim Android readiness without a physical-device test.
12. Keep the user-facing progress report split into: implemented, tested, pushed, still missing, blocked.

## 7. Immediate priority order

1. Establish a clean, repeatable baseline test run and reconcile documentation with actual code.
2. Complete and verify the global terrain/water/ecology vertical slice (not every biome at once).
3. Complete weapon/combat behavior and mobile aiming; impact feedback source contract now passes, but in-engine VFX and Android performance remain unverified.
4. Upgrade the ground vehicle to a robust gameplay system before adding more vehicle classes.
5. Build water and air vehicle vertical slices.
6. Turn macro-regions into actual playable mission regions with persistence.
7. Profile and validate on physical Android devices.
