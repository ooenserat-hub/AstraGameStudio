extends SceneTree

const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await process_frame
    var near_mesh: ArrayMesh = streamer._build_terrain_mesh(Vector2i(0, 0), 16)
    var far_mesh: ArrayMesh = streamer._build_terrain_mesh(Vector2i(1, 0), 8)
    var near_vertices: PackedVector3Array = near_mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
    var far_vertices: PackedVector3Array = far_mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
    assert(near_vertices.size() == 16 * 16 * 6, "near LOD must contain 16x16 cells")
    assert(far_vertices.size() == 8 * 8 * 6, "far LOD must contain 8x8 cells")

    var near_edge: Dictionary = {}
    var far_edge: Dictionary = {}
    for vertex in near_vertices:
        if is_equal_approx(vertex.x, 128.0):
            near_edge[snappedf(vertex.z, 0.01)] = vertex.y
    for vertex in far_vertices:
        if is_equal_approx(vertex.x, -128.0):
            far_edge[snappedf(vertex.z, 0.01)] = vertex.y
    assert(near_edge.size() == 17, "near edge must contain 17 vertices")
    assert(far_edge.size() == 9, "far edge must contain 9 vertices")
    for z in far_edge.keys():
        assert(near_edge.has(z), "near edge must include every far edge coordinate")
        assert(absf(near_edge[z] - far_edge[z]) < 0.0001, "adjacent near/far terrain heights must match")

    var mountain_range := 0.0
    for x in range(200, 2200, 100):
        for z in range(200, 2200, 100):
            mountain_range = maxf(mountain_range, streamer._height_at(float(x), float(z)))
    assert(mountain_range > 20.0, "terrain must include elevated mountain formations")
    streamer.queue_free()
    await process_frame
    print("DEAD_ZONE_TERRAIN_CONTINUITY_PASS mixed_lod_edges=verified mountains=verified")
    quit(0)
