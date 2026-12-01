extends SceneTree

const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await process_frame

    assert(streamer._landmarks.size() == 5, "manifest must load five authored landmark definitions")

    var fixtures := [
        {"cell": Vector2i(1, 5), "id": "petra_inspired", "meshes": 8},
        {"cell": Vector2i(5, 5), "id": "giza_inspired", "meshes": 4},
        {"cell": Vector2i(8, 5), "id": "paris_inspired", "meshes": 8},
        {"cell": Vector2i(11, 6), "id": "london_inspired", "meshes": 8},
        {"cell": Vector2i(2, 2), "id": "rome_inspired", "meshes": 8}
    ]

    for fixture in fixtures:
        var region := Node3D.new()
        region.position = Vector3((float(fixture.cell.x) + 0.5) * 256.0, 0.0, (float(fixture.cell.y) + 0.5) * 256.0)
        root.add_child(region)
        streamer._build_landmark_for_cell(region, fixture.cell, true)
        var landmark_nodes := region.get_children().filter(func(node): return node.is_in_group("world_landmark"))
        assert(landmark_nodes.size() == 1, "each configured anchor cell must spawn exactly one landmark")
        var landmark: Node3D = landmark_nodes[0]
        assert(landmark.get_meta("landmark_id") == fixture.id, "landmark identity must match the world manifest")
        assert(landmark.get_meta("country") != "", "landmark must retain its country metadata")
        var meshes := landmark.find_children("*", "MeshInstance3D", true, false)
        assert(meshes.size() >= int(fixture.meshes), "landmark must contain actual 3D mesh geometry")
        var collision_bodies := landmark.find_children("*", "StaticBody3D", true, false)
        var collision_shapes := landmark.find_children("*", "CollisionShape3D", true, false)
        assert(collision_bodies.size() > 0, "landmark must block player movement at solid structures")
        assert(collision_shapes.size() >= collision_bodies.size(), "every landmark collision body must have a shape")
        for body in collision_bodies:
            assert(body.is_in_group("landmark_collision"), "landmark colliders must be tagged for diagnostics")
        if fixture.id == "petra_inspired":
            for body in collision_bodies:
                var at: Vector3 = body.position
                assert(not (absf(at.x) < 4.0 and at.y < 7.0 and absf(at.z) < 1.6), "Petra facade entrance must remain physically open")
        region.queue_free()

    var non_anchor := Node3D.new()
    root.add_child(non_anchor)
    streamer._build_landmark_for_cell(non_anchor, Vector2i(1, 4), true)
    assert(non_anchor.get_children().is_empty(), "non-anchor cells must not spawn duplicate landmarks")

    var repeated_atlas := Node3D.new()
    root.add_child(repeated_atlas)
    streamer._build_landmark_for_cell(repeated_atlas, Vector2i(13, 5), true)
    assert(repeated_atlas.get_children().is_empty(), "the first atlas landmarks must not be duplicated in repeated macro tiles")

    streamer.queue_free()
    non_anchor.queue_free()
    repeated_atlas.queue_free()
    await process_frame
    print("AFTERFALL_LANDMARK_RUNTIME_PASS landmarks=5 mesh_geometry=verified anchor_uniqueness=verified metadata=verified")
    quit(0)
