import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME = path.join(ROOT, 'Games', 'Afterfall3D');
const read = relative => readFile(path.join(GAME, relative), 'utf8');

test('road network is a native streamed region component with deterministic grid corridors', async () => {
  const [road, streamer] = await Promise.all([
    read('scripts/world_road_network.gd'),
    read('scripts/world_region_streamer.gd')
  ]);
  assert.match(road, /class_name AfterfallWorldRoadNetwork/);
  assert.match(road, /ROAD_CELL_INTERVAL := 3/);
  assert.match(road, /posmod\(_cell\.y, ROAD_CELL_INTERVAL\)/);
  assert.match(road, /posmod\(_cell\.x, ROAD_CELL_INTERVAL\)/);
  assert.match(road, /SAMPLES_PER_REGION := 32/);
  assert.match(road, /func get_navigation_graph\(\) -> Dictionary/);
  assert.match(road, /road:junction:/);
  assert.match(road, /ROAD_WIDTH := 6\.0/);
  assert.match(road, /_height_sampler\.call\(/);
  assert.match(road, /create_trimesh_shape\(\)/);
  assert.match(streamer, /AfterfallWorldRoadNetwork\.new\(\)/);
  assert.match(streamer, /road_network\.configure\(/);
  assert.match(streamer, /road_network\.set_collision_enabled\(near_player\)/);
  assert.ok((await stat(path.join(GAME, 'scripts', 'world_road_network.gd'))).isFile());
});

test('road collision is released outside the active radius and restored on promotion', async () => {
  const road = await read('scripts/world_road_network.gd');
  const runtime = await read('tests/world_streamer_runtime_test.gd');
  assert.match(road, /func set_collision_enabled\(enabled: bool\)/);
  assert.match(road, /remove_child\(_collision_body\)/);
  assert.match(runtime, /prefetch region must not allocate road collision/);
  assert.match(runtime, /prefetched road must gain collision when promoted/);
  assert.match(runtime, /demoted region must release road collision/);
  const continuity = await read('tests/road_network_continuity_test.gd');
  assert.match(continuity, /horizontal_boundary=verified vertical_boundary=verified graph_connectivity=verified collision_lifecycle=verified/);
  assert.match(continuity, /neighbor road edge heights must match/);
});
