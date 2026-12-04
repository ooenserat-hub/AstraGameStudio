extends SceneTree

const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await process_frame

    var wetland := Node3D.new()
    wetland.position = Vector3(512.0, 0.0, 512.0)
    root.add_child(wetland)
    streamer._build_biome_features(wetland, Vector2i(2, 2), "wetland", true)

    var flowers := get_nodes_in_group("flower")
    var frogs := get_nodes_in_group("frog")
    assert(flowers.size() == 4, "active wetland must spawn four deterministic flower props")
    assert(frogs.size() == 2, "active wetland must spawn two frog props")
    assert(get_nodes_in_group("flora").size() == 4, "flowers must be registered in the flora group")
    assert(get_nodes_in_group("small_fauna").size() == 2, "frogs must be registered as small fauna")

    var desert := Node3D.new()
    desert.position = Vector3(768.0, 0.0, 512.0)
    root.add_child(desert)
    streamer._build_biome_features(desert, Vector2i(3, 2), "sand_desert", true)
    assert(get_nodes_in_group("frog").size() == 2, "desert region must not spawn wetland frogs")
    assert(get_nodes_in_group("flower").size() == 4, "desert region must not receive unsupported flower habitat props")

    wetland.queue_free()
    desert.queue_free()
    streamer.queue_free()
    await process_frame
    print("AFTERFALL_BIOME_ECOLOGY_PASS flowers=verified frogs=verified habitat_gating=verified")
    quit(0)
