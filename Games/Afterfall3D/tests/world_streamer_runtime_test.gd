extends SceneTree

const MAIN_SCENE = preload("res://scenes/main.tscn")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var scene := MAIN_SCENE.instantiate()
    root.add_child(scene)
    await process_frame
    await physics_frame
    await process_frame

    var player := scene.get("player") as CharacterBody3D
    var streamer := scene.get_node_or_null("WorldRegionStreamer")
    assert(is_instance_valid(player), "main scene must create a player")
    assert(is_instance_valid(streamer), "main scene must attach the region streamer")
    player.set_physics_process(false)

    streamer.call("_refresh_regions")
    var initial_count: int = streamer.get_loaded_region_count()
    var initial_cells: Array[Vector2i] = streamer.get_loaded_cells()
    assert(initial_count == 25, "initial streaming window should be 5x5 regions")
    assert(initial_cells.has(Vector2i.ZERO), "initial region should include world origin")

    player.global_position = Vector3(900.0, 2.0, 0.0)
    streamer.call("_refresh_regions")
    var shifted_cells: Array[Vector2i] = streamer.get_loaded_cells()
    assert(streamer.get_loaded_region_count() == 25, "streaming must maintain its configured resident ceiling")
    assert(shifted_cells.has(Vector2i(3, 0)), "new player region must be loaded")
    assert(not shifted_cells.has(Vector2i.ZERO), "distant old region must be unloaded")
    assert(initial_cells != shifted_cells, "region window must shift with the player")

    scene.queue_free()
    await process_frame
    print("AFTERFALL_WORLD_STREAMER_RUNTIME_PASS initial=25 shifted=25")
    quit(0)
