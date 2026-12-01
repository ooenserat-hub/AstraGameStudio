# AFTERFALL — Global Open World Production Specification

**Approved direction:** One connected global open world, streamed by regions.
**Runtime:** Godot 4.7.2, Compatibility renderer, Android-first.
**Status:** Production architecture and first runtime streaming module; content remains incremental.

## 1. Product vision

AFTERFALL is one connected, fictionalized Earth-scale survival world. It is not a menu of unrelated levels and not a literal 1:1 planet simulation. Continents, countries, cities, wilderness and landmarks are represented as connected, authored game regions. Adjacent outdoor regions connect through roads, trails, rivers, passes, coastlines, caves and traversal routes. Interiors and special encounters may use controlled transitions when required.

The world must feel broad and varied while remaining feasible on Android. Nearby regions are resident in memory; distant regions are unloaded and represented by compact world data.

## 2. Non-negotiable pillars

1. Connected geography and consistent region boundaries.
2. Meaningful density: every released region has missions, discoveries, resources, wildlife, threats and reasons to return.
3. Survival systems react to biome, climate, weather and time.
4. Traversal is playable: parachute insertion, helicopter fast-rope, climbing, rappelling, ziplines, swimming, diving, parkour and vehicles.
5. Ecology includes flowers, roses, trees, medicinal/toxic plants, frogs, insects, birds, fish and habitat-specific wildlife.
6. New regions, missions, characters and events can be added as data-driven content.
7. Android performance requires streaming, LOD, culling, pooling and distance-based AI simulation.

## 3. World topology and streaming

Use a connected region graph on a shared world-coordinate system.

Each region definition contains a stable ID, biome, geographic inspiration, bounds, neighbors, entry/exit links, mission IDs, resource tables, spawn profiles, weather profile and asset references.

- Outdoor region size target: 256 × 256 world metres.
- Active radius: 1 region around the player.
- Prefetch radius: 2 regions.
- Initial resident ceiling: 25 region roots (5 × 5 window).
- Far terrain uses inexpensive silhouettes/impostors in later passes.
- Unloaded regions preserve discovery, mission, harvest, named-threat and event state.
- Interiors/caves are sub-regions connected to their parent outdoor region.
- Fast travel is optional and unlocked at safe hubs; it does not replace physical traversal.

The initial runtime module creates and unloads deterministic biome region roots around the player. Its current procedural geometry is a streaming proof, not final terrain art or a finished world.

## 4. Biome and terrain coverage

### Landforms
Mountain ranges, alpine peaks, foothills, hills, plateaus, plains, grasslands, valleys, ravines, canyons, cliffs, rocky deserts, dunes, badlands, volcanic fields, caves, sinkholes, islands and coastlines.

### Climate regions
Tropical, equatorial, temperate, Mediterranean, arid, semi-arid, alpine, subarctic, arctic, monsoon and seasonal transition zones.

### Water
Rivers, streams, deltas, lakes, waterfalls, wetlands, marshes, mangroves, beaches, reefs, open sea and underwater caves. Water bodies need swimming rules, current profiles, shore transitions and underwater visibility.

### Vegetation and small life
Trees, shrubs, grasses, flowers, roses, medicinal plants, toxic plants, fungi, moss, reeds, frogs, butterflies, insects, birds, fish and larger wildlife. Selected species should signal habitat, weather, nearby water, danger, season or resource availability.

## 5. Landmark and cultural regions

Create original, respectful, game-ready interpretations of:
- Petra and Wadi Musa, Jordan.
- Giza plateau and surrounding desert, Egypt.
- Paris and its urban river corridor, France.
- London and the Thames corridor, United Kingdom.
- Rome and its archaeological/urban layers, Italy.
- Additional ancient settlements, ports, villages, industrial districts and modern cities.

Landmarks should be recognizable through geographic setting, massing and architectural language, while gameplay layouts remain original. Do not present fictional disasters as historical facts. Use original or properly licensed assets; do not copy protected game maps, films, logos or character designs. Respect cultural and archaeological context.

## 6. Initial macro-regions and campaign

1. **The Green Scar:** temperate forest, grassland, rivers and abandoned settlements.
2. **The High Divide:** alpine mountains, snowfields, cliffs and rope routes.
3. **The Red Expanse:** dunes, rocky desert, oasis networks and extreme heat.
4. **The Stone Memory:** Petra-inspired sandstone region, ravines, caves and archaeological routes.
5. **The Old Kingdom:** Giza-inspired plateau, desert corridors and underground discoveries.
6. **The Drowned Metropolis:** fictionalized European urban districts inspired by Paris and London, canals, bridges, tunnels and rooftops.
7. **The Ash Frontier:** volcanic terrain, islands, coastal storms and geothermal hazards.
8. **The Deep Wild:** tropical rainforest, wetlands, deltas and underwater routes.
9. **The White Silence:** arctic tundra, glaciers, blizzards and scarce shelter.

Each macro-region is subdivided into connected streamed regions. Mission families include main story, rescue, supply recovery, exploration, archaeological discovery, wildlife tracking, survival trials, traversal challenges, defense, stealth, horror encounters and dynamic world events.

## 7. Traversal systems

All traversal features must be reusable state machines with physics, animation hooks, input mapping, camera response, stamina/failure handling and QA scenarios.

- Parachute: deployment, steering, drag, landing prediction, obstacle collision and landing state.
- Fast rope: helicopter insertion, controlled descent, detach and landing transition.
- Climbing: surface detection, hand/foot anchors, stamina, fall risk and route affordances.
- Rappelling: anchor, controlled descent, braking, detach and recovery.
- Zipline: attach/detach, speed, endpoint validation and collision safety.
- Swimming/diving: buoyancy, oxygen, currents, surface detection and underwater visibility.
- Parkour: vault, mantle, ledge traversal and fall recovery.
- Vehicles: ground, water and air interfaces with safe entry/exit and mobile controls.

A traversal feature is not complete until the player can enter, control, exit, fail safely and repeat it in a real gameplay test.

## 8. Character canon

Preserve the existing 16-character roster in `AFTERFALL_CHARACTER_ROSTER.md`: eight selectable original survivors and eight distinct infected/horror archetypes. This is the current implementation canon; do not replace it with a different roster split.

Each entry needs a distinct role, attributes, abilities, weaknesses, equipment profile, story arc, model/rig and animation requirements. The current roster documentation correctly distinguishes playable engineering models from final production art.

## 9. Technical ownership

Keep responsibilities modular:
- WorldGraph / RegionRegistry.
- RegionStreamer / RegionLifecycle.
- BiomeCatalog / BiomeRules.
- TerrainGenerator / TerrainCollision.
- WaterAndNavigation.
- FloraAndFaunaSpawner.
- WeatherAndTime.
- MissionAndEncounterDirector.
- TraversalStateMachines.
- CharacterRoster / CharacterAbilities.
- SaveState / RegionPersistence.
- AndroidPerformanceBudget.

Definitions belong in versioned JSON/resources. Runtime systems validate IDs and references before loading content.

## 10. Region quality gates

A region is production-ready only when:
- It loads and unloads repeatedly without leaks or duplicate actors.
- Its boundaries connect to declared neighbors.
- Collision, navigation and traversal routes are verified.
- Mission objectives can be completed and saved.
- Biome resources, wildlife and threats follow spawn rules.
- Low/mid Android performance and memory budgets are measured.
- Touch controls, safe areas, pause/resume and lifecycle are tested.
- Asset provenance and licenses are recorded.
- Automated regression and human playtests pass.

## 11. Honest status

The current Afterfall 3D project is an early procedural survival slice. The runtime now loads the nine declared macro-regions from the world manifest through a deterministic 3×3 macro atlas, and streamed cells select only biomes declared by their parent macro-region. It still uses placeholder geometry and does not claim a finished planet-scale world, authored Petra/Giza/Paris/London landmarks, final art, fully modelled characters, or production-ready traversal. Track each feature with implementation and test evidence.

## 12. Region coordinate contract (runtime)

- Region cell `(x, z)` owns the world-space rectangle `[x * region_size, (x + 1) * region_size]` × `[z * region_size, (z + 1) * region_size]`.
- The region root is positioned at the cell center: `((x + 0.5) * region_size, 0, (z + 0.5) * region_size)`.
- Terrain vertices remain local and centered around the region root, spanning `-region_size / 2` through `+region_size / 2`.
- Terrain height sampling uses the corresponding world-space vertex coordinates, not the cell corner as the local origin.
- Runtime regression verifies origin-cell bounds, 256 m mesh dimensions, and the shifted cell `(3, 0)` covering world X `768..1024`.
- This contract prevents gaps and player/terrain mismatch at region transitions. Any future change to cell indexing, terrain origin, or region size must update the same regression test.

## 13. Continuous mountain and valley terrain

- A separate seeded continental noise field creates broad mountain zones, while ridged detail creates more pronounced peaks.
- A continuous curved valley profile carves a low corridor across cell boundaries.
- Heights are sampled in world coordinates, so neighboring meshes share identical edge heights regardless of region creation order.
- The starter area retains its existing smooth flattening blend.
- `terrain_continuity_test.gd` verifies 17 shared border vertices and samples a 2 km area for elevated terrain.
- This is procedural terrain geometry, not authored landmarks, cave interiors, or final art. Mobile frame-time and memory budgets still require profiling on a real Android device.

## 14. Runtime terrain LOD and collision streaming

- Active cells inside the configured Chebyshev radius use a 16 × 16 terrain grid and own a trimesh collision body.
- Prefetched cells outside the active radius use an 8 × 8 terrain grid and do not allocate terrain collision.
- When the player crosses a cell boundary, already-resident cells are promoted or demoted in place; their region roots and biome features are retained.
- Terrain border heights are sampled from a shared 8-segment edge profile. The 16-segment active edge interpolates the same coarse edge samples as its 8-segment neighbor, preventing geometric cracks across mixed LOD boundaries.
- The runtime test checks near/far vertex budgets, collision presence/absence, and promotion of a previously prefetched region.
- The continuity test checks matching heights at every shared near/far edge coordinate.
- This is a geometry and collision workload reduction, not a measured Android FPS guarantee. Device profiling remains a release gate.

## 15. Deterministic road network and collision streaming

- Each streamed region owns a deterministic road-network component generated from integer cell coordinates; no random per-load road placement is used.
- East-west corridors occupy rows whose Z cell coordinate is divisible by three. North-south corridors occupy columns whose X cell coordinate is divisible by three. The shared world-space corridor center therefore remains identical on both sides of a region boundary.
- Each road strip is six metres wide and sampled at 32 longitudinal intervals per region. Both road edges sample the same world-space terrain height function used by the terrain generator, with a small surface offset to avoid z-fighting.
- Road chunks terminate exactly on region boundaries. Adjacent chunks are checked for matching boundary vertex coordinates and heights.
- Each chunk also publishes a local navigation graph with stable boundary-node IDs, world-space positions, edge IDs and measured edge lengths. East-west and north-south segments share a junction node at intersections, allowing a future world-level graph assembler to merge neighboring chunks without duplicate boundary nodes.
- Road render geometry remains resident with its region, while trimesh road collision exists only inside the active radius and is created/released during promotion/demotion.
- Runtime checks cover deterministic corridor presence, road mesh vertex budget, active/prefetch collision allocation, promotion/demotion, and cross-region boundary continuity.
- This milestone supplies connected procedural road corridors only. It does not yet claim terrain-grade routing, road shoulders/markings, bridges, tunnels, vehicle handling, traffic, or mission routing; those require separate implementation and tests.
## 16. Manifest-backed macro-region atlas

- The runtime parses the `macro_regions` array from `world_manifest.json`; it no longer chooses every cell from the global biome catalog when nine valid macro-region definitions are present.
- The first nine macro-regions form a deterministic 3×3 atlas. Each atlas slot covers a 4×4 block of streamed cells, so one macro-region spans 1,024 × 1,024 world metres at the current 256 m cell size.
- Each cell selects its biome only from the `biomes` array of its parent macro-region. This keeps The High Divide from randomly becoming a tropical rainforest, for example.
- Atlas coordinates repeat every three macro-regions in each axis. Negative coordinates use positive modulo and remain deterministic.
- `biome_atlas_test.gd` validates all nine atlas slots and all 144 cells in the 3×3 macro atlas, including negative-coordinate wrapping.
- This is a regional data-routing milestone, not a claim that every biome already has distinct final terrain, ecology, architecture, or missions. Those remain separate production tasks.
## 17. First habitat-gated flora and small-fauna pass

- Streamed forest, grassland, wetland, river-valley, oasis and mangrove cells can now spawn deterministic low-poly flower props.
- Flower props are grouped under `flora` and `flower`, use simple stem/petal/center meshes, and receive deterministic positions from the region seed.
- Wetland, swamp, mangrove, river, river-valley, river-delta and oasis cells can spawn low-poly frog props.
- Frog props are grouped under `small_fauna` and `frog`; desert cells do not receive wetland frogs through this spawner.
- Active cells spawn a small number of props; prefetched cells use a reduced count to respect the mobile streaming budget.
- `biome_ecology_test.gd` verifies flower/frog creation and habitat gating in Godot runtime.
- These are static placeholder props, not animated or simulated wildlife. Seasonal growth, species AI, sound, harvesting, resource regrowth, and final art remain unimplemented.
## 18. Manifest-driven landmark placement and first 3D landmark blockout

- Landmark definitions are now loaded from the world manifest at runtime, rather than remaining descriptive metadata only.
- Each landmark declares a parent macro-region, a unique 4×4 local streamed-cell anchor, a country/reference label, and a structure generator ID.
- The first landmark production blockout creates five original low-poly structures: a Petra-inspired sandstone facade, a Giza-inspired three-pyramid plateau, a Paris-inspired tower and river crossing, a London-inspired clock tower and bridge, and a Roman-inspired forum.
- Landmark nodes are tagged with `world_landmark` and retain stable ID, country, reference, and active/prefetch metadata for later mission, discovery, map, and interaction systems.
- Landmark placement is deterministic and anchor-only. It does not duplicate across repeated macro-atlas tiles.
- `landmark_runtime_test.gd` verifies all five anchors, mesh geometry, metadata, uniqueness, and non-anchor exclusion in Godot runtime.
- These are original low-poly gameplay blockouts inspired by real-world geography, not accurate historical reconstructions or final art. Collision, interiors, traversal routes, mission scripting, cultural detail review, and final assets remain follow-on work.
## 19. Landmark collision and walk-through access pass

- Landmark blockout solids now receive dedicated `StaticBody3D` and `CollisionShape3D` components on the player/world collision layer, tagged as `landmark_collision` for diagnostics.
- Box architecture uses matching box colliders; columns and pyramid masses use conservative cylinder collision approximations. These are gameplay blockout colliders, not final detailed collision meshes.
- The Petra-inspired facade was split into left/right wings and a lintel so the central entrance remains physically open instead of being blocked by one full-width wall.
- The landmark runtime test now checks that every landmark has collision bodies and shapes, that colliders are tagged, and that the Petra entrance corridor remains free of blocking colliders.
- Detailed interior layouts, stairs, ladders, destructible geometry, per-surface traversal tags, and final navigation baking remain future work.
## 20. First ground-vehicle vertical slice

- Added an original light utility vehicle runtime using a `CharacterBody3D` arcade-physics controller, a single chassis collider, and low-cost body/cabin/wheel visuals.
- The vehicle is spawned into the real Afterfall main scene and registers itself in `ground_vehicles` for player proximity interaction.
- Player entry hides the character mesh and disables the player capsule collider; exit restores both and places the player beside the vehicle.
- Keyboard interaction is bound to G. Android touch controls expose a DRIVE interaction button. The existing movement joystick controls throttle, reverse, and steering.
- The first runtime test verifies proximity entry, driver ownership, seated collision handling, forward acceleration, steering yaw, seat following, and safe exit.
- This is an arcade handling prototype, not a realistic suspension/tyre simulation. It does not yet implement damage, fuel, drivetrain/gearbox, wheel suspension, vehicle audio, passengers, garage persistence, or water/air vehicles.
