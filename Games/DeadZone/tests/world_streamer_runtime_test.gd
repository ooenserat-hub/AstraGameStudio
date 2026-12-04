extends SceneTree

const MAIN_SCENE = preload("res://scenes/main.tscn")

func _initialize() -> void:
    call_deferred("_run")

func _find_region(streamer: Node, cell: Vector2i) -> Node3D:
    for child in streamer.get_children():
        if child is Node3D and child.name.begins_with("Region_%d_%d_" % [cell.x, cell.y]):
            return child
    return null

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

    var origin_region := _find_region(streamer, Vector2i.ZERO)
    assert(is_instance_valid(origin_region), "origin region root must exist")
    assert(is_equal_approx(origin_region.position.x, 128.0), "origin region root must be centered at 128m")
    assert(is_equal_approx(origin_region.position.z, 128.0), "origin region root must be centered at 128m")
    var terrain := origin_region.get_node_or_null("ProceduralTerrain") as MeshInstance3D
    assert(is_instance_valid(terrain), "region must contain terrain mesh")
    var terrain_bounds := terrain.mesh.get_aabb()
    assert(is_equal_approx(terrain_bounds.position.x, -128.0), "terrain min X must align with cell boundary")
    assert(is_equal_approx(terrain_bounds.position.z, -128.0), "terrain min Z must align with cell boundary")
    assert(is_equal_approx(terrain_bounds.size.x, 256.0), "terrain width must match region size")
    assert(is_equal_approx(terrain_bounds.size.z, 256.0), "terrain depth must match region size")
    assert(terrain.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() == 16 * 16 * 6, "active LOD must use 16 subdivisions")
    assert(is_instance_valid(origin_region.get_node_or_null("RegionGroundCollision")), "active region must have terrain collision")
    var origin_roads := origin_region.get_node_or_null("RoadNetwork") as AfterfallWorldRoadNetwork
    assert(is_instance_valid(origin_roads), "region must own a road network")
    assert(origin_roads.get_segment_count() == 2, "origin region must contain crossing east-west and north-south road segments")
    assert(origin_roads.get_road_mesh().surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() == 32 * 6 * 2, "crossing road geometry must contain two 32-step strips")
    assert(is_instance_valid(origin_roads.get_node_or_null("RoadCollision")), "active road network must have collision")

    var far_region := _find_region(streamer, Vector2i(2, 0))
    assert(is_instance_valid(far_region), "far prefetch region must exist")
    var far_terrain := far_region.get_node_or_null("ProceduralTerrain") as MeshInstance3D
    assert(far_terrain.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() == 8 * 8 * 6, "far LOD must use 8 subdivisions")
    assert(far_region.get_node_or_null("RegionGroundCollision") == null, "far region must not allocate terrain collision")
    var far_roads := far_region.get_node_or_null("RoadNetwork") as AfterfallWorldRoadNetwork
    assert(is_instance_valid(far_roads) and far_roads.get_segment_count() == 1, "prefetch region must retain deterministic road geometry")
    assert(far_roads.get_node_or_null("RoadCollision") == null, "prefetch region must not allocate road collision")

    player.global_position = Vector3(900.0, 2.0, 0.0)
    streamer.call("_refresh_regions")
    var shifted_cells: Array[Vector2i] = streamer.get_loaded_cells()
    assert(streamer.get_loaded_region_count() == 25, "streaming must maintain its configured resident ceiling")
    assert(shifted_cells.has(Vector2i(3, 0)), "new player region must be loaded")
    var shifted_region := _find_region(streamer, Vector2i(3, 0))
    assert(is_instance_valid(shifted_region), "shifted region root must exist")
    assert(is_equal_approx(shifted_region.position.x, 896.0), "region 3 must cover world X coordinates 768..1024")
    assert(is_instance_valid(shifted_region.get_node_or_null("RegionGroundCollision")), "new active region must have collision")
    assert(not shifted_cells.has(Vector2i.ZERO), "distant old region must be unloaded")
    assert(initial_cells != shifted_cells, "region window must shift with the player")

    # Cell 5 was already resident as a far LOD; crossing into cell 4 must promote it.
    player.global_position = Vector3(1150.0, 2.0, 0.0)
    streamer.call("_refresh_regions")
    var promoted_region := _find_region(streamer, Vector2i(5, 0))
    assert(is_instance_valid(promoted_region), "prefetched cell 5 must remain resident")
    assert(is_instance_valid(promoted_region.get_node_or_null("RegionGroundCollision")), "prefetched region must gain terrain collision when promoted to active")
    var promoted_roads := promoted_region.get_node_or_null("RoadNetwork") as AfterfallWorldRoadNetwork
    assert(is_instance_valid(promoted_roads.get_node_or_null("RoadCollision")), "prefetched road must gain collision when promoted to active")
    var promoted_terrain := promoted_region.get_node_or_null("ProceduralTerrain") as MeshInstance3D
    assert(promoted_terrain.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() == 16 * 16 * 6, "promoted region must rebuild to active LOD")

    # Move one more cell: cell 3 remains prefetched but must lose its active collision.
    player.global_position = Vector3(1400.0, 2.0, 0.0)
    streamer.call("_refresh_regions")
    var demoted_region := _find_region(streamer, Vector2i(3, 0))
    assert(is_instance_valid(demoted_region), "cell 3 must remain in the prefetch window")
    assert(demoted_region.get_node_or_null("RegionGroundCollision") == null, "demoted region must release terrain collision")
    var demoted_roads := demoted_region.get_node_or_null("RoadNetwork") as AfterfallWorldRoadNetwork
    assert(demoted_roads.get_node_or_null("RoadCollision") == null, "demoted region must release road collision")
    var demoted_terrain := demoted_region.get_node_or_null("ProceduralTerrain") as MeshInstance3D
    assert(demoted_terrain.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() == 8 * 8 * 6, "demoted region must rebuild to far LOD")

    scene.queue_free()
    await process_frame
    print("AFTERFALL_WORLD_STREAMER_RUNTIME_PASS lod=verified terrain_collision=verified road_collision=verified promotion=verified demotion=verified")
    quit(0)
