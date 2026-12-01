import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME = path.join(ROOT, 'Games', 'Afterfall3D');
const read = relative => readFile(path.join(GAME, relative), 'utf8');

test('traversal engine exposes explicit modes and safe entry/exit contracts', async () => {
  const engine = await read('scripts/traversal_engine.gd');
  for (const mode of ['GROUND','CLIMB','RAPPEL','ZIPLINE','PARACHUTE','FAST_ROPE','SWIM','DIVE']) {
    assert.ok(engine.includes(mode), mode);
  }
  for (const method of ['begin_climb','begin_rappel','attach_zipline','deploy_parachute','begin_fast_rope','enter_water','exit_water','detach','tick','snapshot']) {
    assert.match(engine, new RegExp('func ' + method + '\\('), method);
  }
  assert.match(engine, /oxygen = maxf\(0\.0, oxygen - delta\)/);
  assert.match(engine, /OXYGEN DEPLETED/);
  assert.match(engine, /zipline_progress = minf\(1\.0/);
});

test('player owns traversal state, raycasts tagged anchors and routes jump and parachute input', async () => {
  const [player, game, manifestText] = await Promise.all([
    read('scripts/player.gd'), read('scripts/game.gd'), read('game.json')
  ]);
  const manifest = JSON.parse(manifestText);
  assert.match(player, /TRAVERSAL_ENGINE_SCRIPT\.new\(\)/);
  assert.match(player, /traversal\.tick\(/);
  assert.match(player, /PhysicsRayQueryParameters3D\.create/);
  for (const method of ['configure_character','select_character','take_damage','attack','_build_body','collect_weapon_pickup','collect_scrap']) assert.match(player, new RegExp('func ' + method + '\\('), method);
  assert.match(player, /signal player_died/);
  for (const group of ['climbable','rappel_anchor','fast_rope_anchor','zipline_anchor']) assert.ok(player.includes(group), group);
  for (const action of ['jump','traversal_action','traversal_descend','traversal_dive','deploy_parachute']) assert.ok(game.includes('"' + action + '"'));
  assert.ok(player.includes('traversal.deploy_parachute(self)'));
  assert.ok(manifest.assets.includes('scripts/traversal_engine.gd'));
});

test('global region terrain replaces the finite boxed arena and creates real water volumes', async () => {
  const [game, streamer] = await Promise.all([read('scripts/game.gd'), read('scripts/world_region_streamer.gd')]);
  assert.match(game, /RegionStreamer owns terrain and collision/);
  assert.doesNotMatch(game, /Vector3\(42, 0\.7, 42\)/);
  assert.match(game, /_add_traversal_anchor\(/);
  assert.match(game, /&"climbable"/);
  assert.match(streamer, /var water_volume := Area3D\.new\(\)/);
  assert.match(streamer, /body_entered\.connect\(_on_water_body_entered/);
  assert.match(streamer, /body_exited\.connect\(_on_water_body_exited/);
});

test('Android touch UI provides traversal, parachute and controlled descent actions', async () => {
  const touch = await read('scripts/touch_controls.gd');
  for (const action of ['traversal_action','deploy_parachute','traversal_descend']) {
    assert.ok(touch.includes('return &"' + action + '"'), action);
  }
  for (const label of ['CLIMB','JUMP','DOWN']) assert.ok(touch.includes('"' + label + '"'), label);
  assert.ok(touch.indexOf('var action := _action_at(event.position)') < touch.indexOf('event.position.distance_to(aim_origin)'), 'action buttons must win hit-testing when they overlap the aim pad');
});

test('character animator has persistent traversal poses and runtime state-machine test', async () => {
  const [animator, player, testScript, worldTest] = await Promise.all([
    read('scripts/character_animator.gd'),
    read('scripts/player.gd'),
    readFile(path.join(GAME, 'tests', 'traversal_engine_test.gd'), 'utf8'),
    readFile(path.join(GAME, 'tests', 'world_streamer_runtime_test.gd'), 'utf8')
  ]);
  assert.match(animator, /func set_traversal_pose\(/);
  for (const pose of ['climb','rappel','zipline','parachute','swim','dive']) assert.ok(animator.includes('"' + pose + '"'), pose);
  assert.match(player, /animator\.set_traversal_pose\(pose\)/);
  assert.match(player, /func get_traversal_state\(/);
  assert.match(animator, /func set_traversal_pose\(/);
  assert.match(await read('scripts/game.gd'), /name = "TraversalStatus"/);
  assert.match(await read('scripts/game.gd'), /O2 %02d%%/);
  for (const assertion of ['climb should attach','zipline should own movement','parachute should deploy','diving should consume oxygen','fast rope should descend']) {
    assert.ok(testScript.includes(assertion), assertion);
  }
  assert.ok((await stat(path.join(GAME, 'scripts', 'traversal_engine.gd'))).isFile());
  for (const assertion of ['initial streaming window should be 5x5 regions','new player region must be loaded','distant old region must be unloaded']) {
    assert.ok(worldTest.includes(assertion), assertion);
  }
});
