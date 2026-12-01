extends SceneTree

const PLAYER_SCRIPT = preload("res://scripts/player.gd")
const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")
const TRAVERSAL_SCRIPT = preload("res://scripts/traversal_engine.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var player = PLAYER_SCRIPT.new()
    player.set_physics_process(false)
    root.add_child(player)
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await physics_frame
    await physics_frame

    player.enter_water(2.0, 101)
    player.enter_water(2.0, 101)
    assert(player.water_contact_count == 1, "duplicate enter from one water volume must be idempotent")
    player.enter_water(3.0, 202)
    assert(player.water_contact_count == 2, "distinct overlapping water volumes must be tracked independently")
    player.exit_water(101)
    assert(player.water_contact_count == 1, "leaving one volume must retain the other water contact")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.SWIM, "leaving one overlapping volume must not end swimming")
    player.exit_water(101)
    assert(player.water_contact_count == 1, "duplicate exit must not decrement another volume")
    player.exit_water(202)
    assert(player.water_contact_count == 0, "leaving the final volume must clear all water contacts")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.GROUND, "leaving the final volume must restore ground mode")

    var region := Node3D.new()
    root.add_child(region)
    var area := Area3D.new()
    area.collision_layer = 0
    area.collision_mask = 1
    area.add_to_group("water_volume")
    var shape := CollisionShape3D.new()
    var box := BoxShape3D.new()
    box.size = Vector3(8.0, 8.0, 8.0)
    shape.shape = box
    area.add_child(shape)
    region.add_child(area)
    await physics_frame
    await physics_frame
    assert(area.get_overlapping_bodies().has(player), "test player must physically overlap the streamed water Area3D")
    var volume_id := area.get_instance_id()
    streamer._on_water_body_entered(player, 1.5, volume_id)
    assert(player.water_contact_count == 1, "streamed area should register as a water contact")
    streamer._release_region_water_contacts(region)
    assert(player.water_contact_count == 0, "unloading a region must release its active water contacts")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.GROUND, "unloading the final water region must restore ground mode")

    region.free()
    streamer.free()
    player.free()
    await process_frame
    print("AFTERFALL_WATER_CONTACT_REGISTRY_PASS dedupe=verified overlap=verified unload_release=verified")
    quit(0)
