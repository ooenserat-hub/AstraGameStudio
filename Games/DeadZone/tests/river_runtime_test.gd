extends SceneTree

const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await process_frame

    var west_cell := Vector2i(0, 0)
    var east_cell := Vector2i(1, 0)
    assert(streamer._river_intersects_region(west_cell), "the meandering river must cross the western test region")
    assert(streamer._river_intersects_region(east_cell), "the same river must continue into the adjacent eastern region")

    var west_region := Node3D.new()
    west_region.position = Vector3(128.0, 0.0, 128.0)
    root.add_child(west_region)
    streamer._build_river_feature(west_region, west_cell)
    var east_region := Node3D.new()
    east_region.position = Vector3(384.0, 0.0, 128.0)
    root.add_child(east_region)
    streamer._build_river_feature(east_region, east_cell)

    var west_surface := west_region.get_node_or_null("RiverSurface") as MeshInstance3D
    var east_surface := east_region.get_node_or_null("RiverSurface") as MeshInstance3D
    assert(is_instance_valid(west_surface) and is_instance_valid(east_surface), "both streamed cells must render the continuous river surface")
    assert(west_surface.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() > 0, "river surface must contain real triangle geometry")
    assert(east_surface.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX].size() > 0, "adjacent river surface must contain real triangle geometry")

    var west_end: Vector3 = west_region.get_meta("river_east_sample")
    var east_start: Vector3 = east_region.get_meta("river_west_sample")
    assert(west_end.distance_to(east_start) < 0.0001, "river centerline and surface height must match exactly at the streamed region seam")
    assert(is_equal_approx(float(west_region.get_meta("river_channel_width_m")), 14.0), "river channel width must be explicit and measurable")

    var west_volume_count := 0
    var east_volume_count := 0
    for child in west_region.get_children():
        if child is Area3D and child.is_in_group("water_volume"):
            west_volume_count += 1
            assert(child.get_child_count() == 1, "each river volume must own a collision shape")
    for child in east_region.get_children():
        if child is Area3D and child.is_in_group("water_volume"):
            east_volume_count += 1
            assert(child.get_child_count() == 1, "each adjacent river volume must own a collision shape")
    assert(west_volume_count >= 24, "river must provide continuous swim/dive trigger volumes across the western region")
    assert(east_volume_count >= 24, "river must provide continuous swim/dive trigger volumes across the eastern region")

    west_region.free()
    east_region.free()
    streamer.free()
    await process_frame
    print("DEAD_ZONE_RIVER_RUNTIME_PASS curved_mesh=verified adjacent_seam=verified swim_volumes=verified")
    quit(0)
