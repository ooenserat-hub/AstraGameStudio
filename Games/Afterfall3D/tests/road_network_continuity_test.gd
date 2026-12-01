extends SceneTree

func _height_at(world_x: float, world_z: float) -> float:
    return sin(world_x * 0.013) * 4.0 + cos(world_z * 0.017) * 2.5

func _edge_vertices(road: AfterfallWorldRoadNetwork, world_x: float) -> Array[Vector3]:
    var result: Array[Vector3] = []
    var vertices: PackedVector3Array = road.get_road_mesh().surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
    for local_vertex in vertices:
        var world_vertex: Vector3 = road.to_global(local_vertex)
        if absf(world_vertex.x - world_x) < 0.0001:
            result.append(world_vertex)
    return result

func _edge_vertices_z(road: AfterfallWorldRoadNetwork, world_z: float) -> Array[Vector3]:
    var result: Array[Vector3] = []
    var vertices: PackedVector3Array = road.get_road_mesh().surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
    for local_vertex in vertices:
        var world_vertex: Vector3 = road.to_global(local_vertex)
        if absf(world_vertex.z - world_z) < 0.0001:
            result.append(world_vertex)
    return result

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var west := AfterfallWorldRoadNetwork.new()
    var east := AfterfallWorldRoadNetwork.new()
    root.add_child(west)
    root.add_child(east)
    west.position = Vector3(128.0, 0.0, 128.0)
    east.position = Vector3(384.0, 0.0, 128.0)
    west.configure(Vector2i(0, 0), 256.0, Callable(self, "_height_at"), true)
    east.configure(Vector2i(1, 0), 256.0, Callable(self, "_height_at"), true)

    assert(west.get_segment_count() == 2, "origin grid intersection must contain two road segments")
    assert(east.get_segment_count() == 1, "adjacent region must continue the east-west road")
    assert(is_instance_valid(west.get_node_or_null("RoadCollision")), "active road chunk must have collision")
    assert(is_instance_valid(east.get_node_or_null("RoadCollision")), "neighbor road chunk must have collision")

    var west_edge := _edge_vertices(west, 256.0)
    var east_edge := _edge_vertices(east, 256.0)
    assert(west_edge.size() >= 2 and east_edge.size() >= 2, "both chunks must expose road vertices at the shared boundary")
    for west_vertex in west_edge:
        var found_match := false
        for east_vertex in east_edge:
            if is_equal_approx(west_vertex.z, east_vertex.z):
                assert(absf(west_vertex.y - east_vertex.y) <= 0.0001, "neighbor road edge heights must match")
                found_match = true
                break
        assert(found_match, "every west chunk boundary vertex must have a matching east chunk vertex")

    var north := AfterfallWorldRoadNetwork.new()
    root.add_child(north)
    north.position = Vector3(128.0, 0.0, 384.0)
    north.configure(Vector2i(0, 1), 256.0, Callable(self, "_height_at"), true)
    var south_edge := _edge_vertices_z(west, 256.0)
    var north_edge := _edge_vertices_z(north, 256.0)
    assert(south_edge.size() >= 2 and north_edge.size() >= 2, "vertical corridor must expose both sides of its shared boundary")
    for south_vertex in south_edge:
        var found_match := false
        for north_vertex in north_edge:
            if is_equal_approx(south_vertex.x, north_vertex.x):
                assert(absf(south_vertex.y - north_vertex.y) <= 0.0001, "vertical neighbor road edge heights must match")
                found_match = true
                break
        assert(found_match, "every south chunk boundary vertex must have a matching north chunk vertex")

    east.set_collision_enabled(false)
    assert(east.get_node_or_null("RoadCollision") == null, "demoted road chunk must release collision")
    east.set_collision_enabled(true)
    assert(is_instance_valid(east.get_node_or_null("RoadCollision")), "promoted road chunk must restore collision")

    west.queue_free()
    east.queue_free()
    north.queue_free()
    await process_frame
    print("AFTERFALL_ROAD_NETWORK_CONTINUITY_PASS horizontal_boundary=verified vertical_boundary=verified collision_lifecycle=verified")
    quit(0)
