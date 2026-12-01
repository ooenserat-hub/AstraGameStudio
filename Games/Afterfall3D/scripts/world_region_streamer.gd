extends Node3D
class_name AfterfallWorldRegionStreamer

signal region_loaded(cell: Vector2i, biome_id: String)
signal region_unloaded(cell: Vector2i)

@export var target_path: NodePath
@export_file("*.json") var manifest_path := "res://world/world_manifest.json"
@export_range(64.0, 1024.0, 16.0) var region_size := 256.0
@export_range(1, 3, 1) var active_radius := 1
@export_range(1, 2, 1) var prefetch_radius := 2
@export_range(0.1, 2.0, 0.1) var refresh_interval := 0.4

var _target: Node3D
var _biome_ids: Array[String] = []
var _macro_regions: Array[Dictionary] = []
var _regions: Dictionary = {}
var _last_center := Vector2i(2147483647, 2147483647)
var _refresh_timer := 0.0
var _height_noise: FastNoiseLite
var _detail_noise: FastNoiseLite
var _ridge_noise: FastNoiseLite

func _ready() -> void:
    _height_noise = FastNoiseLite.new()
    _height_noise.seed = 7319
    _height_noise.frequency = 0.0038
    _height_noise.fractal_octaves = 4
    _height_noise.fractal_gain = 0.52
    _detail_noise = FastNoiseLite.new()
    _detail_noise.seed = 1947
    _detail_noise.frequency = 0.022
    _detail_noise.fractal_octaves = 2
    _ridge_noise = FastNoiseLite.new()
    _ridge_noise.seed = 42871
    _ridge_noise.frequency = 0.0012
    _ridge_noise.fractal_octaves = 3
    _load_biome_catalog()
    _resolve_target()
    _refresh_timer = 0.0

func _process(delta: float) -> void:
    if not is_instance_valid(_target):
        _resolve_target()
    if not is_instance_valid(_target):
        return
    _refresh_timer -= delta
    if _refresh_timer <= 0.0:
        _refresh_timer = refresh_interval
        _refresh_regions()

func bind_target(target: Node3D) -> void:
    _target = target
    _last_center = Vector2i(2147483647, 2147483647)
    _refresh_regions()

func get_loaded_region_count() -> int:
    return _regions.size()

func get_loaded_cells() -> Array[Vector2i]:
    var result: Array[Vector2i] = []
    for cell in _regions.keys():
        result.append(cell)
    return result

func _resolve_target() -> void:
    if not target_path.is_empty():
        var candidate := get_node_or_null(target_path)
        if candidate is Node3D:
            _target = candidate
            return
    var player := get_tree().get_first_node_in_group("player")
    if player is Node3D:
        _target = player

func _load_biome_catalog() -> void:
    _biome_ids.clear()
    _macro_regions.clear()
    if FileAccess.file_exists(manifest_path):
        var file := FileAccess.open(manifest_path, FileAccess.READ)
        if file:
            var parsed = JSON.parse_string(file.get_as_text())
            if parsed is Dictionary:
                var streaming: Dictionary = parsed.get("streaming", {})
                region_size = clampf(float(streaming.get("region_size_meters", region_size)), 64.0, 1024.0)
                var max_roots := maxi(9, int(streaming.get("max_resident_region_roots", 25)))
                var allowed_prefetch := 2 if max_roots >= 25 else 1
                prefetch_radius = clampi(int(streaming.get("prefetch_radius_regions", prefetch_radius)), 1, allowed_prefetch)
                active_radius = clampi(int(streaming.get("active_radius_regions", active_radius)), 1, prefetch_radius)
                var catalog = parsed.get("biome_catalog", [])
                if catalog is Array:
                    for value in catalog:
                        if value is String and not value.is_empty():
                            _biome_ids.append(value)
                var macro_catalog = parsed.get("macro_regions", [])
                if macro_catalog is Array:
                    for value in macro_catalog:
                        if value is Dictionary and value.has("biomes") and value.biomes is Array and not value.biomes.is_empty():
                            _macro_regions.append(value)
    if _biome_ids.is_empty():
        _biome_ids = ["grassland", "temperate_forest", "sand_desert", "alpine", "wetland", "dense_urban"]

func _cell_for_position(position: Vector3) -> Vector2i:
    return Vector2i(floori(position.x / region_size), floori(position.z / region_size))

func _refresh_regions() -> void:
    if not is_instance_valid(_target):
        return
    var center := _cell_for_position(_target.global_position)
    if center == _last_center and not _regions.is_empty():
        return

    var wanted: Dictionary = {}
    for x in range(center.x - prefetch_radius, center.x + prefetch_radius + 1):
        for z in range(center.y - prefetch_radius, center.y + prefetch_radius + 1):
            var cell := Vector2i(x, z)
            wanted[cell] = true
            if not _regions.has(cell):
                var near_player: bool = _is_cell_active(cell, center)
                _create_region(cell, near_player)

    for existing in _regions.keys():
        if not wanted.has(existing):
            var old_root: Node3D = _regions[existing]
            if is_instance_valid(old_root):
                old_root.queue_free()
            _regions.erase(existing)
            region_unloaded.emit(existing)

    for cell in _regions.keys():
        _update_region_detail(cell, _regions[cell], _is_cell_active(cell, center))
    _last_center = center

func _is_cell_active(cell: Vector2i, center: Vector2i) -> bool:
    return abs(cell.x - center.x) <= active_radius and abs(cell.y - center.y) <= active_radius

func _create_region(cell: Vector2i, near_player: bool) -> void:
    var biome_id := _biome_for_cell(cell)
    var root := Node3D.new()
    root.name = "Region_%d_%d_%s" % [cell.x, cell.y, biome_id]
    root.position = Vector3((float(cell.x) + 0.5) * region_size, 0.0, (float(cell.y) + 0.5) * region_size)
    add_child(root)
    _regions[cell] = root

    var terrain := MeshInstance3D.new()
    terrain.name = "ProceduralTerrain"
    terrain.material_override = _make_material(_ground_color(biome_id))
    root.add_child(terrain)
    root.set_meta("terrain_subdivisions", 0)
    _build_biome_features(root, cell, biome_id, near_player)
    var road_network := AfterfallWorldRoadNetwork.new()
    road_network.name = "RoadNetwork"
    root.add_child(road_network)
    road_network.configure(cell, region_size, Callable(self, "_height_at"), near_player)
    _update_region_detail(cell, root, near_player)
    region_loaded.emit(cell, biome_id)

func _update_region_detail(cell: Vector2i, root: Node3D, near_player: bool) -> void:
    if not is_instance_valid(root):
        return
    var subdivisions := 16 if near_player else 8
    if int(root.get_meta("terrain_subdivisions", 0)) != subdivisions:
        var terrain := root.get_node_or_null("ProceduralTerrain") as MeshInstance3D
        if not is_instance_valid(terrain):
            return
        var terrain_mesh := _build_terrain_mesh(cell, subdivisions)
        terrain.mesh = terrain_mesh
        root.set_meta("terrain_subdivisions", subdivisions)
        var floor_body := root.get_node_or_null("RegionGroundCollision") as StaticBody3D
        if near_player:
            if not is_instance_valid(floor_body):
                floor_body = StaticBody3D.new()
                floor_body.name = "RegionGroundCollision"
                floor_body.collision_layer = 1
                floor_body.collision_mask = 1
                root.add_child(floor_body)
                var floor_shape := CollisionShape3D.new()
                floor_shape.name = "TerrainCollisionShape"
                floor_shape.shape = terrain_mesh.create_trimesh_shape()
                floor_body.add_child(floor_shape)
            else:
                var shape := floor_body.get_node_or_null("TerrainCollisionShape") as CollisionShape3D
                if is_instance_valid(shape):
                    shape.shape = terrain_mesh.create_trimesh_shape()
        elif is_instance_valid(floor_body):
            root.remove_child(floor_body)
            floor_body.free()
    var road_network := root.get_node_or_null("RoadNetwork") as AfterfallWorldRoadNetwork
    if is_instance_valid(road_network):
        road_network.set_collision_enabled(near_player)

func _build_terrain_mesh(cell: Vector2i, subdivisions: int = 16) -> ArrayMesh:
    subdivisions = clampi(subdivisions, 4, 64)
    var surface := SurfaceTool.new()
    surface.begin(Mesh.PRIMITIVE_TRIANGLES)
    var step := region_size / float(subdivisions)
    var origin_x := (float(cell.x) + 0.5) * region_size
    var origin_z := (float(cell.y) + 0.5) * region_size
    for z in range(subdivisions):
        for x in range(subdivisions):
            var x0 := -region_size * 0.5 + float(x) * step
            var x1 := x0 + step
            var z0 := -region_size * 0.5 + float(z) * step
            var z1 := z0 + step
            var p00 := Vector3(x0, _terrain_boundary_height(cell, x0, z0, origin_x, origin_z), z0)
            var p10 := Vector3(x1, _terrain_boundary_height(cell, x1, z0, origin_x, origin_z), z0)
            var p01 := Vector3(x0, _terrain_boundary_height(cell, x0, z1, origin_x, origin_z), z1)
            var p11 := Vector3(x1, _terrain_boundary_height(cell, x1, z1, origin_x, origin_z), z1)
            _add_terrain_vertex(surface, p00, origin_x + x0, origin_z + z0)
            _add_terrain_vertex(surface, p01, origin_x + x0, origin_z + z1)
            _add_terrain_vertex(surface, p10, origin_x + x1, origin_z + z0)
            _add_terrain_vertex(surface, p10, origin_x + x1, origin_z + z0)
            _add_terrain_vertex(surface, p01, origin_x + x0, origin_z + z1)
            _add_terrain_vertex(surface, p11, origin_x + x1, origin_z + z1)
    return surface.commit()

func _terrain_boundary_height(cell: Vector2i, local_x: float, local_z: float, origin_x: float, origin_z: float) -> float:
    const EDGE_SEGMENTS := 8
    var half := region_size * 0.5
    var on_x_edge := absf(absf(local_x) - half) < 0.001
    var on_z_edge := absf(absf(local_z) - half) < 0.001
    if not on_x_edge and not on_z_edge:
        return _height_at(origin_x + local_x, origin_z + local_z)
    var edge_step := region_size / float(EDGE_SEGMENTS)
    if on_x_edge:
        var edge_x := origin_x + local_x
        var x_edge_coordinate := (local_z + half) / edge_step
        var x_lower_index := clampi(floori(x_edge_coordinate), 0, EDGE_SEGMENTS)
        var x_upper_index := mini(x_lower_index + 1, EDGE_SEGMENTS)
        var x_blend := clampf(x_edge_coordinate - float(x_lower_index), 0.0, 1.0)
        var x_lower_z := origin_z - half + float(x_lower_index) * edge_step
        var x_upper_z := origin_z - half + float(x_upper_index) * edge_step
        return lerpf(_height_at(edge_x, x_lower_z), _height_at(edge_x, x_upper_z), x_blend)
    var edge_z := origin_z + local_z
    var z_edge_coordinate := (local_x + half) / edge_step
    var z_lower_index := clampi(floori(z_edge_coordinate), 0, EDGE_SEGMENTS)
    var z_upper_index := mini(z_lower_index + 1, EDGE_SEGMENTS)
    var z_blend := clampf(z_edge_coordinate - float(z_lower_index), 0.0, 1.0)
    var z_lower_x := origin_x - half + float(z_lower_index) * edge_step
    var z_upper_x := origin_x - half + float(z_upper_index) * edge_step
    return lerpf(_height_at(z_lower_x, edge_z), _height_at(z_upper_x, edge_z), z_blend)

func _add_terrain_vertex(surface: SurfaceTool, point: Vector3, world_x: float, world_z: float) -> void:
    surface.set_normal(_terrain_normal(world_x, world_z))
    surface.add_vertex(point)

func _terrain_normal(world_x: float, world_z: float) -> Vector3:
    const SAMPLE_DISTANCE := 2.0
    var slope_x := (_height_at(world_x + SAMPLE_DISTANCE, world_z) - _height_at(world_x - SAMPLE_DISTANCE, world_z)) / (SAMPLE_DISTANCE * 2.0)
    var slope_z := (_height_at(world_x, world_z + SAMPLE_DISTANCE) - _height_at(world_x, world_z - SAMPLE_DISTANCE)) / (SAMPLE_DISTANCE * 2.0)
    return Vector3(-slope_x, 1.0, -slope_z).normalized()

func _height_at(world_x: float, world_z: float) -> float:
    var broad := _height_noise.get_noise_2d(world_x, world_z) * 8.0
    var detail := _detail_noise.get_noise_2d(world_x, world_z) * 1.25
    var distance_from_start := Vector2(world_x, world_z).length()
    var blend := clampf((distance_from_start - 24.0) / 48.0, 0.0, 1.0)
    blend = blend * blend * (3.0 - 2.0 * blend)
    var continental := _ridge_noise.get_noise_2d(world_x, world_z)
    var mountain_mask := smoothstep(0.05, 0.58, continental)
    var ridges: float = pow(1.0 - abs(_height_noise.get_noise_2d(world_x * 1.8, world_z * 1.8)), 3.0)
    var mountain_height := mountain_mask * (12.0 + ridges * 42.0)
    var river_axis := sin(world_x * 0.0017) * 85.0
    var river_distance: float = absf(world_z - river_axis)
    var valley_mask := 1.0 - smoothstep(28.0, 115.0, river_distance)
    return (broad + detail + mountain_height - valley_mask * 9.0) * blend

func _biome_for_cell(cell: Vector2i) -> String:
    var macro_x := floori(float(cell.x) / 4.0)
    var macro_z := floori(float(cell.y) / 4.0)
    if _macro_regions.size() >= 9:
        # The first nine manifest macro-regions form a stable 3x3 world atlas.
        # Each macro-region spans 4x4 streamed cells (1,024m per side).
        var atlas_x := posmod(macro_x, 3)
        var atlas_z := posmod(macro_z, 3)
        var macro_index := atlas_z * 3 + atlas_x
        var macro_region: Dictionary = _macro_regions[macro_index]
        var regional_biomes: Array = macro_region.get("biomes", [])
        if not regional_biomes.is_empty():
            var local_x := posmod(cell.x, 4)
            var local_z := posmod(cell.y, 4)
            var local_hash: int = absi(local_x * 73856093 + local_z * 19349663)
            return String(regional_biomes[local_hash % regional_biomes.size()])
    var hash_value: int = absi(macro_x * 73856093 + macro_z * 19349663)
    return _biome_ids[hash_value % _biome_ids.size()]

func _build_biome_features(root: Node3D, cell: Vector2i, biome_id: String, near_player: bool) -> void:
    var rng := RandomNumberGenerator.new()
    rng.seed = absi(cell.x * 73856093 + cell.y * 19349663) + 1
    var count := 10 if near_player else 3
    if biome_id.contains("forest") or biome_id.contains("rainforest") or biome_id.contains("pine"):
        for index in range(count):
            var at := Vector3(rng.randf_range(-region_size * 0.43, region_size * 0.43), 0.0, rng.randf_range(-region_size * 0.43, region_size * 0.43))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z)
            _make_tree(root, at, rng.randf_range(0.75, 1.35), biome_id)
    elif biome_id.contains("desert") or biome_id == "oasis" or biome_id == "canyon":
        for index in range(count):
            var at := Vector3(rng.randf_range(-region_size * 0.43, region_size * 0.43), 0.0, rng.randf_range(-region_size * 0.43, region_size * 0.43))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z)
            _add_rock(root, at, rng.randf_range(1.2, 4.5), _ground_color(biome_id).darkened(0.12))
    elif biome_id.contains("urban") or biome_id.contains("city") or biome_id == "rooftop" or biome_id == "subway_tunnel":
        for index in range(count):
            var width := rng.randf_range(5.0, 13.0)
            var height := rng.randf_range(4.0, 18.0)
            var depth := rng.randf_range(5.0, 13.0)
            var at := Vector3(rng.randf_range(-region_size * 0.4, region_size * 0.4), 0.0, rng.randf_range(-region_size * 0.4, region_size * 0.4))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z) + height * 0.5
            _add_box(root, at, Vector3(width, height, depth), Color(0.22, 0.25, 0.26))
    elif biome_id.contains("alpine") or biome_id.contains("snow") or biome_id.contains("glacier") or biome_id.contains("arctic"):
        for index in range(count):
            var at := Vector3(rng.randf_range(-region_size * 0.43, region_size * 0.43), 0.0, rng.randf_range(-region_size * 0.43, region_size * 0.43))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z)
            _add_rock(root, at, rng.randf_range(2.0, 7.0), Color(0.55, 0.61, 0.64))
    else:
        for index in range(count):
            var at := Vector3(rng.randf_range(-region_size * 0.43, region_size * 0.43), 0.0, rng.randf_range(-region_size * 0.43, region_size * 0.43))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z)
            _add_rock(root, at, rng.randf_range(0.7, 2.0), _ground_color(biome_id).darkened(0.18))

    if biome_id.contains("river") or biome_id.contains("wetland") or biome_id.contains("swamp") or biome_id.contains("delta") or biome_id == "lake":
        var water_mesh := BoxMesh.new()
        water_mesh.size = Vector3(region_size, 0.035, region_size * 0.14)
        var water := MeshInstance3D.new()
        water.mesh = water_mesh
        water.position = Vector3(0.0, _height_at(root.global_position.x, root.global_position.z) + 0.12, 0.0)
        var water_material := StandardMaterial3D.new()
        water_material.albedo_color = Color(0.08, 0.27, 0.34, 0.78)
        water_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
        water_material.roughness = 0.24
        water.material_override = water_material
        root.add_child(water)
        var surface_y := water.position.y
        var water_volume := Area3D.new()
        water_volume.name = "WaterVolume"
        water_volume.collision_layer = 0
        water_volume.collision_mask = 1
        water_volume.add_to_group("water_volume")
        var volume_shape := CollisionShape3D.new()
        var volume_box := BoxShape3D.new()
        volume_box.size = Vector3(region_size, 40.0, region_size * 0.14)
        volume_shape.shape = volume_box
        volume_shape.position.y = surface_y - 19.5
        water_volume.add_child(volume_shape)
        water_volume.body_entered.connect(_on_water_body_entered.bind(surface_y + root.global_position.y))
        water_volume.body_exited.connect(_on_water_body_exited)
        root.add_child(water_volume)

func _on_water_body_entered(body: Node3D, surface_y: float) -> void:
    if body.has_method("enter_water"):
        body.enter_water(surface_y)

func _on_water_body_exited(body: Node3D) -> void:
    if body.has_method("exit_water"):
        body.exit_water()

func _make_tree(parent: Node3D, at: Vector3, scale_value: float, biome_id: String) -> void:
    var trunk := CylinderMesh.new()
    trunk.top_radius = 0.22 * scale_value
    trunk.bottom_radius = 0.38 * scale_value
    trunk.height = 3.4 * scale_value
    _add_mesh(parent, trunk, at + Vector3(0.0, trunk.height * 0.5, 0.0), Vector3.ONE, Color(0.24, 0.17, 0.12))
    var crown := SphereMesh.new()
    crown.radius = 1.65 * scale_value
    crown.height = 3.0 * scale_value
    var leaf_color := Color(0.12, 0.27, 0.17) if not biome_id.contains("pine") else Color(0.09, 0.2, 0.16)
    _add_mesh(parent, crown, at + Vector3(0.0, 3.1 * scale_value, 0.0), Vector3(1.0, 1.2, 1.0), leaf_color)

func _add_rock(parent: Node3D, at: Vector3, scale_value: float, color: Color) -> void:
    var rock := SphereMesh.new()
    rock.radius = 1.0
    rock.height = 1.7
    _add_mesh(parent, rock, at + Vector3(0.0, scale_value * 0.45, 0.0), Vector3(scale_value * 1.25, scale_value * 0.8, scale_value), color)

func _add_box(parent: Node3D, at: Vector3, size: Vector3, color: Color) -> void:
    var mesh := BoxMesh.new()
    mesh.size = size
    _add_mesh(parent, mesh, at, Vector3.ONE, color)

func _add_mesh(parent: Node3D, mesh: Mesh, at: Vector3, scale_value: Vector3, color: Color) -> void:
    var instance := MeshInstance3D.new()
    instance.mesh = mesh
    instance.position = at
    instance.scale = scale_value
    instance.material_override = _make_material(color)
    parent.add_child(instance)

func _make_material(color: Color) -> StandardMaterial3D:
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.roughness = 0.92
    return material

func _ground_color(biome_id: String) -> Color:
    match biome_id:
        "temperate_forest", "pine_forest", "tropical_rainforest":
            return Color(0.13, 0.2, 0.15)
        "grassland":
            return Color(0.27, 0.31, 0.17)
        "sand_desert", "oasis", "arid_hills":
            return Color(0.55, 0.39, 0.22)
        "rocky_desert", "canyon", "sandstone_canyon":
            return Color(0.39, 0.25, 0.18)
        "alpine", "snowfield", "arctic_tundra", "glacier":
            return Color(0.53, 0.59, 0.61)
        "river", "river_valley", "lake", "wetland", "swamp", "river_delta", "mangrove":
            return Color(0.17, 0.25, 0.19)
        "volcanic_field", "geothermal":
            return Color(0.16, 0.13, 0.12)
        "dense_urban", "river_city", "subway_tunnel", "rooftop", "flooded_district":
            return Color(0.2, 0.22, 0.22)
        _:
            return Color(0.25, 0.27, 0.22)
