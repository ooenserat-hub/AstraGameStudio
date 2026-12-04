extends SceneTree

const STREAMER_SCRIPT = preload("res://scripts/world_region_streamer.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var streamer = STREAMER_SCRIPT.new()
    root.add_child(streamer)
    await process_frame

    var expected_first_biomes := [
        "temperate_forest", "alpine", "sand_desert",
        "sandstone_canyon", "desert_plateau", "dense_urban",
        "volcanic_field", "tropical_rainforest", "arctic_tundra"
    ]
    assert(streamer._macro_regions.size() == 9, "world manifest must load all nine macro-regions")

    var visited: Dictionary = {}
    for atlas_z in range(3):
        for atlas_x in range(3):
            var macro_index := atlas_z * 3 + atlas_x
            var base_cell := Vector2i(atlas_x * 4, atlas_z * 4)
            assert(streamer._biome_for_cell(base_cell) == expected_first_biomes[macro_index], "macro atlas cell must resolve to its declared region biome")
            var macro_data: Dictionary = streamer._macro_regions[macro_index]
            var allowed_biomes: Array = macro_data.get("biomes", [])
            for local_z in range(4):
                for local_x in range(4):
                    var cell := base_cell + Vector2i(local_x, local_z)
                    var biome := streamer._biome_for_cell(cell)
                    assert(allowed_biomes.has(biome), "streamed cell biome must belong to its parent macro-region")
                    visited[biome] = true

    assert(streamer._biome_for_cell(Vector2i(-12, 0)) == "temperate_forest", "negative atlas coordinates must wrap deterministically")
    assert(streamer._biome_for_cell(Vector2i(12, 0)) == "temperate_forest", "repeated atlas coordinates must preserve biome identity")
    streamer.queue_free()
    await process_frame
    print("DEAD_ZONE_BIOME_ATLAS_PASS macro_regions=9 cells=144 deterministic=verified")
    quit(0)
