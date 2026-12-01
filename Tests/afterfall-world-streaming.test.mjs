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
  assert.match(streamer, /streaming\.get\("region_size_meters"/);
  assert.match(streamer, /streaming\.get\("max_resident_region_roots"/);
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
  for (const file of ['world/world_manifest.json','scripts/world_region_streamer.gd','scenes/main.tscn']) {
    assert.ok((await stat(path.join(GAME, file))).isFile(), file);
  }
});
