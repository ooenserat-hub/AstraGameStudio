extends SceneTree

const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await process_frame
    var left: ArrayMesh = streamer._build_terrain_mesh(Vector2i(0, 0))
    var right: ArrayMesh = streamer._build_terrain_mesh(Vector2i(1, 0))
    var a: PackedVector3Array = left.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
    var b: PackedVector3Array = right.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
    var edge_left: Dictionary = {}
    var edge_right: Dictionary = {}
    for vertex in a:
        if is_equal_approx(vertex.x, 128.0):
            edge_left[snappedf(vertex.z, 0.01)] = vertex.y
    for vertex in b:
        if is_equal_approx(vertex.x, -128.0):
            edge_right[snappedf(vertex.z, 0.01)] = vertex.y
    assert(edge_left.size() == 17, "expected 17 shared edge vertices")
    assert(edge_right.size() == 17, "expected 17 neighboring edge vertices")
    for z in edge_left.keys():
        assert(edge_right.has(z), "neighbor must share every edge coordinate")
        assert(absf(edge_left[z] - edge_right[z]) < 0.0001, "adjacent terrain heights must match")
    var mountain_range := 0.0
    for x in range(200, 2200, 100):
        for z in range(200, 2200, 100):
            mountain_range = maxf(mountain_range, streamer._height_at(float(x), float(z)))
    assert(mountain_range > 20.0, "terrain must include elevated mountain formations")
    streamer.queue_free()
    await process_frame
    print("AFTERFALL_TERRAIN_CONTINUITY_PASS shared_vertices=17 mountains=verified")
    quit(0)
