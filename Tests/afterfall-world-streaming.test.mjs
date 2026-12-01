import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME = path.join(ROOT, 'Games', 'Afterfall3D');
const read = relative => readFile(path.join(GAME, relative), 'utf8');

test('global world manifest defines a connected, streamed world with Android budgets', async () => {
  const manifest = JSON.parse(await read('world/world_manifest.json'));
  assert.equal(manifest.world_id, 'afterfall_global_world');
  assert.equal(manifest.topology, 'connected_region_graph');
  assert.equal(manifest.streaming.region_size_meters, 256);
  assert.equal(manifest.streaming.max_resident_region_roots, 25);
  assert.ok(manifest.macro_regions.length >= 9);
  assert.ok(manifest.biome_catalog.includes('sand_desert'));
  assert.ok(manifest.biome_catalog.includes('tropical_rainforest'));
  assert.ok(manifest.biome_catalog.includes('arctic_tundra'));
  assert.ok(manifest.landmarks.some(item => item.reference.includes('Petra')));
  assert.ok(manifest.landmarks.some(item => item.reference.includes('Giza')));
  assert.ok(manifest.landmarks.some(item => item.reference.includes('Paris')));
  assert.ok(manifest.landmarks.some(item => item.reference.includes('London')));
  assert.equal(manifest.landmarks.length, 5);
  for (const landmark of manifest.landmarks) {
    assert.ok(landmark.macro_region_id, `${landmark.id} must map to a macro-region`);
    assert.equal(landmark.anchor_cell.length, 2, `${landmark.id} must have a unique region anchor`);
    assert.ok(landmark.structure, `${landmark.id} must select a 3D structure generator`);
  }
  assert.ok(manifest.ecology.flora.includes('roses'));
  assert.ok(manifest.ecology.small_fauna.includes('frogs'));
  for (const movement of ['parachute','helicopter_fast_rope','rock_climbing','rappelling','zipline','swimming','diving']) {
    assert.ok(manifest.traversal_features.includes(movement), movement);
  }
});

test('streaming runtime is attached to the real Afterfall main scene and discovers the player group', async () => {
  const [scene, streamer, player] = await Promise.all([
    read('scenes/main.tscn'),
    read('scripts/world_region_streamer.gd'),
    read('scripts/player.gd')
  ]);
  assert.match(scene, /res:\/\/scripts\/world_region_streamer\.gd/);
  assert.match(streamer, /get_first_node_in_group\("player"\)/);
  assert.match(streamer, /func _refresh_regions\(/);
  assert.match(streamer, /func _create_region\(/);
  assert.match(streamer, /FastNoiseLite\.new\(\)/);
  assert.match(streamer, /func _build_terrain_mesh\(/);
  assert.match(streamer, /create_trimesh_shape\(\)/);
  assert.match(streamer, /get_noise_2d\(/);
  assert.match(streamer, /func _river_center_z\(/);
  assert.match(streamer, /func _river_intersects_region\(/);
  assert.match(streamer, /func _build_river_feature\(/);
  assert.match(streamer, /RiverSurface/);
  assert.match(streamer, /RiverWaterVolume_/);
  assert.match(streamer, /river_bed_mask/);
  assert.match(streamer, /streaming\.get\("region_size_meters"/);
  assert.match(streamer, /streaming\.get\("max_resident_region_roots"/);
  assert.match(streamer, /macro_regions/);
  assert.match(streamer, /_macro_regions\.append\(value\)/);
  assert.match(streamer, /var atlas_x := posmod\(macro_x, 3\)/);
  assert.match(streamer, /var atlas_z := posmod\(macro_z, 3\)/);
  assert.match(streamer, /return String\(regional_biomes\[/);
  assert.match(streamer, /_build_ecology_features\(root, biome_id, near_player, rng\)/);
  assert.match(streamer, /func _make_flower\(/);
  assert.match(streamer, /func _make_frog\(/);
  assert.match(streamer, /_landmarks\.append\(landmark\)/);
  assert.match(streamer, /func _build_landmark_for_cell\(/);
  assert.match(streamer, /func _build_landmark_structure\(/);
  assert.match(streamer, /func _add_landmark_pyramid\(/);
  assert.match(streamer, /func _add_landmark_box\(/);
  assert.match(streamer, /StaticBody3D\.new\(\)/);
  assert.match(streamer, /add_to_group\("landmark_collision"\)/);
  assert.match(streamer, /add_to_group\("world_landmark"\)/);
  assert.match(streamer, /add_to_group\("flora"\)/);
  assert.match(streamer, /add_to_group\("small_fauna"\)/);
  assert.match(streamer, /queue_free\(\)/);
  assert.match(player, /add_to_group\("player"\)/);
});

test('region streamer bounds resident regions and unloads cells outside its prefetch window', async () => {
  const streamer = await read('scripts/world_region_streamer.gd');
  assert.match(streamer, /prefetch_radius := 2/);
  assert.match(streamer, /for x in range\(center\.x - prefetch_radius/);
  assert.match(streamer, /for z in range\(center\.y - prefetch_radius/);
  assert.match(streamer, /if not wanted\.has\(existing\)/);
  assert.match(streamer, /region_unloaded\.emit\(existing\)/);
  assert.match(streamer, /func get_loaded_region_count\(\)/);
});

test('world manifest and runtime script exist as native project assets', async () => {
  for (const file of ['world/world_manifest.json','scripts/world_region_streamer.gd','scenes/main.tscn','tests/biome_atlas_test.gd','tests/biome_ecology_test.gd','tests/landmark_runtime_test.gd']) {
    assert.ok((await stat(path.join(GAME, file))).isFile(), file);
  }
});

test('curved river runtime has cross-region continuity and real swim/dive trigger coverage', async () => {
  const [streamer, runtimeTest] = await Promise.all([
    read('scripts/world_region_streamer.gd'),
    read('tests/river_runtime_test.gd')
  ]);
  assert.match(streamer, /func _river_center_z\(/);
  assert.match(streamer, /func _river_surface_sample\(/);
  assert.match(streamer, /func _river_intersects_region\(/);
  assert.match(streamer, /func _build_river_feature\(/);
  assert.match(streamer, /RiverSurface/);
  assert.match(streamer, /RiverWaterVolume_/);
  assert.match(streamer, /river_bed_mask/);
  assert.match(runtimeTest, /streamed region seam/);
  assert.match(runtimeTest, /continuous swim\/dive trigger volumes/);
});

test('player water traversal integration covers overlap counting, swim, dive, oxygen and final exit', async () => {
  const integration = await read('tests/water_traversal_integration_test.gd');
  assert.match(integration, /player\.enter_water\(2\.5\)/);
  assert.match(integration, /water_contact_count == 2/);
  assert.match(integration, /Mode\.SWIM/);
  assert.match(integration, /Mode\.DIVE/);
  assert.match(integration, /oxygen/);
  assert.match(integration, /leaving one overlapping volume/);
  assert.match(integration, /leaving the final volume/);
});
