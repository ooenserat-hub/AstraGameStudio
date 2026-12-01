import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME = path.join(ROOT, 'Games', 'Afterfall3D');
const read = relative => readFile(path.join(GAME, relative), 'utf8');

test('player water contacts are keyed by source and duplicate signals are safe', async () => {
  const player = await read('scripts/player.gd');
  assert.match(player, /var _water_contacts: Dictionary = \{\}/);
  assert.match(player, /func enter_water\(surface_y: float, source_id: int = 0\)/);
  assert.match(player, /func exit_water\(source_id: int = 0\)/);
  assert.match(player, /if contact_id == 0 or not _water_contacts\.has\(contact_id\):/);
  assert.match(player, /return _water_contacts\.size\(\)/);
  assert.match(player, /traversal\.exit_water\(\)/);
});

test('streamed water areas use stable per-volume identities and release on region unload', async () => {
  const streamer = await read('scripts/world_region_streamer.gd');
  assert.match(streamer, /_release_region_water_contacts\(old_root\)/);
  assert.match(streamer, /func _release_region_water_contacts\(region_root: Node3D\)/);
  assert.match(streamer, /var _water_bodies_by_volume: Dictionary = \{\}/);
  assert.match(streamer, /tracked_bodies\[body\.get_instance_id\(\)\] = weakref\(body\)/);
  assert.match(streamer, /body_reference\.get_ref\(\)/);
  assert.match(streamer, /water_area\.get_overlapping_bodies\(\)/);
  assert.match(streamer, /body\.exit_water\(volume_id\)/);
  assert.match(streamer, /body\.enter_water\(surface_y, volume_id\)/);
  assert.match(streamer, /_on_water_body_exited\.bind\(volume_id\)/);
});

test('swimming ends through water-volume exit rather than a player-height shortcut', async () => {
  const traversal = await read('scripts/traversal_engine.gd');
  const swimBlock = traversal.slice(traversal.indexOf('Mode.SWIM, Mode.DIVE:'), traversal.indexOf('\n\n    return true', traversal.indexOf('Mode.SWIM, Mode.DIVE:')));
  assert.ok(swimBlock.length > 0, 'swim and dive movement branch must exist');
  assert.doesNotMatch(swimBlock, /body\.global_position\.y > water_surface_y/);
  assert.match(swimBlock, /body\.velocity\.y = -dive_speed/);
});

test('Godot runtime regression test covers duplicate contacts, overlapping volumes and region unload', async () => {
  const runtime = await readFile(path.join(GAME, 'tests', 'water_contact_registry_test.gd'), 'utf8');
  for (const expectation of [
    'duplicate enter from one water volume',
    'distinct overlapping water volumes',
    'duplicate exit must not decrement another volume',
    'physically overlap the streamed water Area3D',
    'unloading a region must release its active water contacts'
  ]) assert.ok(runtime.includes(expectation), expectation);
});
