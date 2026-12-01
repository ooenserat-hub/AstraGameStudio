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
  assert.match(touch, /return &"attack"/);
  assert.match(touch, /Input\.action_press\(action\)/);
  assert.match(touch, /return &"sprint"/);
  assert.match(touch, /return &"use_food"/);
  assert.match(touch, /return &"use_water"/);
  assert.match(game, /touch_controls\.set_script\(TOUCH_SCRIPT\)/);
});

test('game manifest inventories every shipped Godot source file', async () => {
  const manifest = JSON.parse(await source('game.json'));
  assert.equal(manifest.id, 'afterfall-3d');
  assert.equal(manifest.runtime, 'godot-4');
  assert.equal(manifest.engineVersion, '4.7.2-stable');
  for (const file of ['project.godot','scenes/main.tscn','scripts/game.gd','scripts/player.gd','scripts/infected.gd','scripts/scrap_pickup.gd','scripts/touch_controls.gd','scripts/ground_vehicle.gd','scripts/world_road_network.gd']) {
    assert.ok(manifest.assets.includes(file), file);
    assert.ok((await stat(path.join(GAME, file))).isFile(), file);
  }
  const { readdir } = await import('node:fs/promises');
  const runtimeScripts = (await readdir(path.join(GAME, 'scripts'))).filter(file => file.endsWith('.gd')).map(file => `scripts/${file}`);
  for (const file of runtimeScripts) assert.ok(manifest.assets.includes(file), `unlisted runtime script: ${file}`);
});

test('first drivable field vehicle integrates with player entry, exit, keyboard and Android touch controls', async () => {
  const [vehicle, player, game, touch, vehicleTest] = await Promise.all([
    source('scripts/ground_vehicle.gd'),
    source('scripts/player.gd'),
    source('scripts/game.gd'),
    source('scripts/touch_controls.gd'),
    readFile(path.join(GAME, 'tests', 'ground_vehicle_runtime_test.gd'), 'utf8')
  ]);
  for (const token of ['func enter_driver(', 'func exit_driver()', 'func get_vehicle_state()', 'move_and_slide()', 'max_speed_mps', 'steering_rate']) assert.ok(vehicle.includes(token), token);
  for (const token of ['func enter_vehicle(', 'func exit_vehicle(', 'func _try_vehicle_interaction(', 'active_vehicle']) assert.ok(player.includes(token), token);
  assert.ok(game.includes('_spawn_ground_vehicle()'));
  assert.ok(game.includes('_bind_key("vehicle_interact", KEY_G)'));
  assert.ok(touch.includes('return &"vehicle_interact"'));
  assert.ok(vehicleTest.includes('AFTERFALL_GROUND_VEHICLE_PASS'));
});

test('infected combat has a readable telegraph, resolved hit window and damage reaction', async () => {
  const infected = await source('scripts/infected.gd');
  for (const token of ['attack_windup := 0.32', 'func _begin_attack()', 'func _resolve_attack()', 'windup_timer', 'knockback +=', 'animator.play_action']) {
    assert.ok(infected.includes(token), token);
  }
});

test('Afterfall ships eight selectable original heroes and eight distinct infected archetypes with shared animation rigs', async () => {
  const [factory, animator, game, player, infected, manifestText] = await Promise.all([
    source('scripts/character_factory.gd'),
    source('scripts/character_animator.gd'),
    source('scripts/game.gd'),
    source('scripts/player.gd'),
    source('scripts/infected.gd'),
    source('game.json')
  ]);
  const manifest = JSON.parse(manifestText);
  assert.match(factory, /const HEROES := \[/);
  assert.match(factory, /const ENEMIES := \[/);
  assert.equal((factory.match(/\{"id":"/g) || []).length, 16);
  for (const asset of ['scripts/character_factory.gd', 'scripts/character_animator.gd']) assert.ok(manifest.assets.includes(asset));
  for (const token of ['build_hero_model', 'build_enemy_model', '_add_hero_gear', '_add_infected_features']) assert.ok(factory.includes(token), token);
  for (const token of ['set_moving', 'play_action', '"attack"', '"hurt"', '"death"']) assert.ok(animator.includes(token), token);
  assert.ok(game.includes('hero_select.item_selected.connect(_on_hero_selected)'));
  assert.ok(game.includes('CHARACTER_FACTORY.enemy(roster_index)'));
  assert.ok(player.includes('func select_character('));
  assert.ok(infected.includes('CHARACTER_FACTORY.build_enemy_model(character_id)'));
});

test('survival needs are simulated and consumables are finite and actionable', async () => {
  const [player, game, engine, survivalTest, manifestText] = await Promise.all([
    source('scripts/player.gd'),
    source('scripts/game.gd'),
    source('scripts/survival_engine.gd'),
    readFile(path.join(GAME, 'tests', 'survival_system_test.gd'), 'utf8'),
    source('game.json')
  ]);
  const manifest = JSON.parse(manifestText);
  for (const token of ['survival.simulate(delta, moving, ambient_temperature_c, sprinting)', 'survival.movement_multiplier()', 'survival.consume_food()', 'survival.consume_water()', 'func apply_injury(']) assert.ok(player.includes(token), token);
  for (const token of ['func simulate(', 'func movement_multiplier()', 'func consume_food()', 'func consume_water()', 'damage_accumulator']) assert.ok(engine.includes(token), token);
  for (const token of ['_bind_key("sprint", KEY_SHIFT)', '_bind_key("use_food", KEY_F)', '_bind_key("use_water", KEY_R)', '_on_survival_changed']) assert.ok(game.includes(token), token);
  assert.ok(manifest.assets.includes('scripts/survival_engine.gd'));
  for (const token of ['hunger decreases over time', 'thirst decreases over time', 'sprinting consumes stamina', 'food cannot be consumed after supplies run out']) assert.ok(survivalTest.includes(token), token);
});

test('weapon framework provides realistic weapon classes, ammunition, reload and switching', async () => {
  const [weapons, player, game, touch, manifestText] = await Promise.all([
    source('scripts/weapon_system.gd'), source('scripts/player.gd'), source('scripts/game.gd'), source('scripts/touch_controls.gd'), source('game.json')
  ]);
  const manifest = JSON.parse(manifestText);
  for (const id of ['service_pistol', 'patrol_rifle', 'pump_shotgun', 'bolt_sniper']) assert.ok(weapons.includes(id), id);
  for (const token of ['func fire(', 'func reload()', 'func _finish_reload()', 'func cycle_weapon(', 'func unlock_weapon(', 'func add_ammo(', 'PhysicsRayQueryParameters3D.create']) assert.ok(weapons.includes(token), token);
  for (const token of ['weapon_system.initialize(self)', 'weapon_system.fire(self, aim_direction)', 'weapon_system.reload()', 'weapon_system.cycle_weapon(1)']) assert.ok(player.includes(token), token);
  for (const token of ['_bind_key("fire_weapon", KEY_K)', '_bind_key("reload_weapon", KEY_Q)', '_bind_key("weapon_next", KEY_E)', '_on_weapon_changed']) assert.ok(game.includes(token), token);
  for (const token of ['return &"fire_weapon"', 'return &"reload_weapon"', 'return &"weapon_next"']) assert.ok(touch.includes(token), token);
  assert.ok(manifest.assets.includes('scripts/weapon_system.gd'));
});
test('weapon pickups unlock field weapons and replenish finite ammunition', async () => {
  const [pickup, player, game, manifestText] = await Promise.all([
    source('scripts/weapon_pickup.gd'), source('scripts/player.gd'), source('scripts/game.gd'), source('game.json')
  ]);
  const manifest = JSON.parse(manifestText);
  assert.match(pickup, /body_entered\.connect/);
  assert.match(pickup, /collect_weapon_pickup/);
  assert.match(player, /func collect_weapon_pickup\(/);
  assert.match(game, /_spawn_weapon_pickups\(\)/);
  assert.ok(manifest.assets.includes('scripts/weapon_pickup.gd'));
});
test('combat feedback includes recoil recovery, muzzle flash, firing and reload animation, and confirmed-hit feedback', async () => {
  const [weapons, player, animator, game] = await Promise.all([
    source('scripts/weapon_system.gd'), source('scripts/player.gd'), source('scripts/character_animator.gd'), source('scripts/game.gd')
  ]);
  for (const token of ['recoil_amount', 'muzzle_timer', 'func _flash_muzzle()', 'muzzle_light.visible', 'vertical_angle']) assert.ok(weapons.includes(token), token);
  assert.ok(player.includes('signal weapon_shot(hit: bool)'));
  assert.ok(player.includes('animator.play_action("fire")'));
  assert.ok(player.includes('animator.play_action("reload")'));
  assert.ok(animator.includes('action_name == "fire"'));
  assert.ok(animator.includes('action_name == "reload"'));
  assert.ok(game.includes('func _on_weapon_shot(hit: bool)'));
  assert.ok(game.includes('HitMarker'));
  assert.ok(weapons.includes('func _spawn_impact_feedback('));
});

test('mobile aim stick is independent from movement and weapon fire uses camera-relative aim', async () => {
  const [aim, player, touch, game, manifestText] = await Promise.all([
    source('scripts/aim_controller.gd'), source('scripts/player.gd'), source('scripts/touch_controls.gd'), source('scripts/game.gd'), source('game.json')
  ]);
  const manifest = JSON.parse(manifestText);
  for (const token of ['func normalize_input(', 'func screen_to_world(', 'func choose_direction(']) assert.ok(aim.includes(token), token);
  for (const token of ['var aim_finger := -1', 'var joystick_finger := -1', 'func _update_aim(', 'func _apply_aim_actions()', 'aim_vector = Vector2.ZERO']) assert.ok(touch.includes(token), token);
  assert.ok(player.includes('AIM_CONTROLLER.choose_direction(aim_input'));
  assert.ok(player.includes('weapon_system.fire(self, aim_direction)'));
  assert.ok(manifest.assets.includes('scripts/aim_controller.gd'));
  assert.ok(game.includes('InputMap.add_action(aim_action)'));
});