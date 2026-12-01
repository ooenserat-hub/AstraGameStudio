import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME = path.join(ROOT, 'Games', 'Afterfall3D');
async function source(relative) { return readFile(path.join(GAME, relative), 'utf8'); }

test('Afterfall 3D is a native Godot 4.7 project using the mobile compatibility renderer', async () => {
  const project = await source('project.godot');
  assert.match(project, /config_version=5/);
  assert.match(project, /run\/main_scene="res:\/\/scenes\/main\.tscn"/);
  assert.match(project, /renderer\/rendering_method\.mobile="gl_compatibility"/);
  assert.match(project, /config\/name="Afterfall - Survival Protocol"/);
});

test('native main scene binds the world simulation script', async () => {
  const scene = await source('scenes/main.tscn');
  assert.match(scene, /type="Script" path="res:\/\/scripts\/game\.gd"/);
  assert.match(scene, /type="Node3D"/);
});

test('survival loop includes player movement, melee, health, scrap, waves and infected pursuit', async () => {
  const [game, player, infected, pickup] = await Promise.all(['scripts/game.gd','scripts/player.gd','scripts/infected.gd','scripts/scrap_pickup.gd'].map(source));
  for (const token of ['_build_world()', '_build_player()', '_spawn_infected()', '_start_wave()', 'defeated >= wave * 3']) assert.ok(game.includes(token), token);
  for (const token of ['move_and_slide()', 'func attack()', 'func take_damage(', 'func collect_scrap(']) assert.ok(player.includes(token), token);
  assert.ok(player.includes('get_nodes_in_group("infected")'));
  for (const token of ['target.global_position', '_steer_around_obstacles(', 'PhysicsRayQueryParameters3D.create', 'func take_damage(']) assert.ok(infected.includes(token), token);
  assert.ok(pickup.includes('body_entered.connect'));
});

test('Android touch controls provide a virtual movement stick and melee action', async () => {
  const [touch, game] = await Promise.all([source('scripts/touch_controls.gd'), source('scripts/game.gd')]);
  assert.match(touch, /InputEventScreenTouch/);
  assert.match(touch, /InputEventScreenDrag/);
  assert.match(touch, /move_left/);
  assert.match(touch, /Input\.action_press\("attack"\)/);
  assert.match(game, /touch_controls\.set_script\(TOUCH_SCRIPT\)/);
});

test('game manifest inventories every shipped Godot source file', async () => {
  const manifest = JSON.parse(await source('game.json'));
  assert.equal(manifest.id, 'afterfall-3d');
  assert.equal(manifest.runtime, 'godot-4');
  assert.equal(manifest.engineVersion, '4.7.2-stable');
  for (const file of ['project.godot','scenes/main.tscn','scripts/game.gd','scripts/player.gd','scripts/infected.gd','scripts/scrap_pickup.gd','scripts/touch_controls.gd']) {
    assert.ok(manifest.assets.includes(file), file);
    assert.ok((await stat(path.join(GAME, file))).isFile(), file);
  }
});

test('infected combat has a readable telegraph, resolved hit window and damage reaction', async () => {
  const infected = await source('scripts/infected.gd');
  for (const token of ['attack_windup := 0.32', 'func _begin_attack()', 'func _resolve_attack()', 'windup_timer', 'knockback +=', 'body_material.albedo_color = Color(0.95, 0.72, 0.58)']) {
    assert.ok(infected.includes(token), token);
  }
});
