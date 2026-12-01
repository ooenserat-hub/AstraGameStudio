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
var _landmarks: Array[Dictionary] = []
var _regions: Dictionary = {}
var _water_bodies_by_volume: Dictionary = {}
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
    _landmarks.clear()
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
                var landmark_catalog = parsed.get("landmarks", [])
                if landmark_catalog is Array:
                    for landmark in landmark_catalog:
                        if landmark is Dictionary and landmark.has("macro_region_id") and landmark.has("anchor_cell") and landmark.has("structure"):
                            _landmarks.append(landmark)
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
                _release_region_water_contacts(old_root)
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
    var river_axis := _river_center_z(world_x)
    var river_distance: float = absf(world_z - river_axis)
    var valley_mask := 1.0 - smoothstep(28.0, 115.0, river_distance)
    var river_bed_mask := 1.0 - smoothstep(5.0, 12.0, river_distance)
    return (broad + detail + mountain_height - valley_mask * 9.0 - river_bed_mask * 1.8) * blend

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

    if _river_intersects_region(cell):
        _build_river_feature(root, cell)
    elif biome_id in ["wetland", "swamp", "mangrove", "lake", "oasis"]:
        _build_still_water_feature(root, biome_id)

    _build_ecology_features(root, biome_id, near_player, rng)
    _build_landmark_for_cell(root, cell, near_player)

func _river_center_z(world_x: float) -> float:
    return sin(world_x * 0.0017) * 85.0

func _river_surface_sample(world_x: float) -> Vector3:
    var center_z := _river_center_z(world_x)
    return Vector3(world_x, _height_at(world_x, center_z) + 0.18, center_z)

func _river_intersects_region(cell: Vector2i) -> bool:
    var half := region_size * 0.5
    var origin_x := (float(cell.x) + 0.5) * region_size
    var origin_z := (float(cell.y) + 0.5) * region_size
    for sample_index in range(17):
        var world_x := origin_x - half + region_size * float(sample_index) / 16.0
        if absf(_river_center_z(world_x) - origin_z) <= half + 7.0:
            return true
    return false

func _build_river_feature(root: Node3D, cell: Vector2i) -> void:
    const SEGMENTS := 32
    const HALF_WIDTH := 7.0
    const WATER_DEPTH := 40.0
    var half := region_size * 0.5
    var origin_x := (float(cell.x) + 0.5) * region_size
    var origin_z := (float(cell.y) + 0.5) * region_size
    var step := region_size / float(SEGMENTS)
    var surface := SurfaceTool.new()
    surface.begin(Mesh.PRIMITIVE_TRIANGLES)
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.035, 0.24, 0.34, 0.84)
    material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    material.roughness = 0.18
    material.metallic = 0.08
    var volume_count := 0

    for segment_index in range(SEGMENTS):
        var x0 := origin_x - half + float(segment_index) * step
        var x1 := x0 + step
        var center_z0 := _river_center_z(x0)
        var center_z1 := _river_center_z(x1)
        var left_z0 := maxf(center_z0 - HALF_WIDTH, origin_z - half) - origin_z
        var right_z0 := minf(center_z0 + HALF_WIDTH, origin_z + half) - origin_z
        var left_z1 := maxf(center_z1 - HALF_WIDTH, origin_z - half) - origin_z
        var right_z1 := minf(center_z1 + HALF_WIDTH, origin_z + half) - origin_z
        var width0 := right_z0 - left_z0
        var width1 := right_z1 - left_z1
        if maxf(width0, width1) < 0.25:
            continue

        var y0 := _height_at(x0, center_z0) + 0.18
        var y1 := _height_at(x1, center_z1) + 0.18
        var left0 := Vector3(x0 - origin_x, y0, left_z0)
        var right0 := Vector3(x0 - origin_x, y0, right_z0)
        var left1 := Vector3(x1 - origin_x, y1, left_z1)
        var right1 := Vector3(x1 - origin_x, y1, right_z1)
        surface.set_normal(Vector3.UP)
        surface.add_vertex(left0)
        surface.set_normal(Vector3.UP)
        surface.add_vertex(right0)
        surface.set_normal(Vector3.UP)
        surface.add_vertex(left1)
        surface.set_normal(Vector3.UP)
        surface.add_vertex(left1)
        surface.set_normal(Vector3.UP)
        surface.add_vertex(right0)
        surface.set_normal(Vector3.UP)
        surface.add_vertex(right1)

        var area := Area3D.new()
        area.name = "RiverWaterVolume_%02d" % segment_index
        area.collision_layer = 0
        area.collision_mask = 1
        area.add_to_group("water_volume")
        var segment_direction := Vector3(x1 - x0, 0.0, center_z1 - center_z0).normalized()
        area.rotation.y = atan2(-segment_direction.z, segment_direction.x)
        var mid_x := (x0 + x1) * 0.5
        var mid_center_z := _river_center_z(mid_x)
        var mid_left_z := maxf(mid_center_z - HALF_WIDTH, origin_z - half)
        var mid_right_z := minf(mid_center_z + HALF_WIDTH, origin_z + half)
        var clipped_width := maxf(0.5, mid_right_z - mid_left_z)
        var volume_shape := CollisionShape3D.new()
        var volume_box := BoxShape3D.new()
        volume_box.size = Vector3(step + 0.1, WATER_DEPTH, clipped_width)
        volume_shape.shape = volume_box
        volume_shape.position.y = -WATER_DEPTH * 0.5
        area.add_child(volume_shape)
        var mid_z := (mid_left_z + mid_right_z) * 0.5
        var surface_y := (_height_at(x0, center_z0) + _height_at(x1, center_z1)) * 0.5 + 0.18
        area.position = Vector3(mid_x - origin_x, surface_y, mid_z - origin_z)
        var volume_id := area.get_instance_id()
        area.body_entered.connect(_on_water_body_entered.bind(surface_y + root.global_position.y, volume_id))
        area.body_exited.connect(_on_water_body_exited.bind(volume_id))
        root.add_child(area)
        volume_count += 1

    if volume_count == 0:
        return
    var water_mesh := MeshInstance3D.new()
    water_mesh.name = "RiverSurface"
    water_mesh.mesh = surface.commit()
    water_mesh.material_override = material
    root.add_child(water_mesh)
    root.set_meta("river_volume_count", volume_count)
    root.set_meta("river_west_sample", _river_surface_sample(origin_x - half))
    root.set_meta("river_east_sample", _river_surface_sample(origin_x + half))
    root.set_meta("river_channel_width_m", HALF_WIDTH * 2.0)

func _build_still_water_feature(root: Node3D, biome_id: String) -> void:
    var water_mesh := CylinderMesh.new()
    water_mesh.top_radius = 26.0 if biome_id == "lake" else 13.0
    water_mesh.bottom_radius = water_mesh.top_radius
    water_mesh.height = 0.08
    water_mesh.radial_segments = 32
    var water := MeshInstance3D.new()
    water.name = "StillWaterSurface"
    water.mesh = water_mesh
    water.position = Vector3(0.0, _height_at(root.global_position.x, root.global_position.z) + 0.12, 0.0)
    var water_material := StandardMaterial3D.new()
    water_material.albedo_color = Color(0.06, 0.25, 0.32, 0.82)
    water_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    water_material.roughness = 0.2
    water.material_override = water_material
    root.add_child(water)
    var water_volume := Area3D.new()
    water_volume.name = "StillWaterVolume"
    water_volume.collision_layer = 0
    water_volume.collision_mask = 1
    water_volume.add_to_group("water_volume")
    var volume_shape := CollisionShape3D.new()
    var volume := CylinderShape3D.new()
    volume.radius = water_mesh.top_radius
    volume.height = 40.0
    volume_shape.shape = volume
    volume_shape.position.y = -20.0
    water_volume.add_child(volume_shape)
    var volume_id := water_volume.get_instance_id()
    water_volume.body_entered.connect(_on_water_body_entered.bind(water.position.y + root.global_position.y, volume_id))
    water_volume.body_exited.connect(_on_water_body_exited.bind(volume_id))
    root.add_child(water_volume)

func _build_landmark_for_cell(root: Node3D, cell: Vector2i, near_player: bool) -> void:
    if _landmarks.is_empty() or _macro_regions.size() < 9:
        return
    var macro_x := floori(float(cell.x) / 4.0)
    var macro_z := floori(float(cell.y) / 4.0)
    if macro_x < 0 or macro_z < 0 or macro_x >= 3 or macro_z >= 3:
        return
    var macro_index := macro_z * 3 + macro_x
    var macro_region: Dictionary = _macro_regions[macro_index]
    var macro_id := String(macro_region.get("id", ""))
    var local_x := posmod(cell.x, 4)
    var local_z := posmod(cell.y, 4)
    for landmark_data in _landmarks:
        if String(landmark_data.get("macro_region_id", "")) != macro_id:
            continue
        var anchor: Array = landmark_data.get("anchor_cell", [])
        if anchor.size() < 2 or int(anchor[0]) != local_x or int(anchor[1]) != local_z:
            continue
        var landmark := Node3D.new()
        landmark.name = "Landmark_" + String(landmark_data.get("id", "unknown"))
        landmark.add_to_group("world_landmark")
        landmark.set_meta("landmark_id", String(landmark_data.get("id", "")))
        landmark.set_meta("country", String(landmark_data.get("country", "")))
        landmark.set_meta("reference", String(landmark_data.get("reference", "")))
        landmark.set_meta("near_player", near_player)
        landmark.position.y = _height_at(root.global_position.x, root.global_position.z) - root.global_position.y
        root.add_child(landmark)
        _build_landmark_structure(landmark, String(landmark_data.get("structure", "")))
        return

func _build_landmark_structure(parent: Node3D, structure_id: String) -> void:
    var sandstone := Color(0.62, 0.43, 0.27)
    var pale_stone := Color(0.72, 0.66, 0.53)
    var dark_stone := Color(0.19, 0.17, 0.14)
    var steel := Color(0.24, 0.29, 0.31)
    var water_color := Color(0.07, 0.22, 0.29)
    match structure_id:
        "petra_facade":
            # Split the facade around a real walk-through entrance; collision follows the openings.
            _add_landmark_box(parent, Vector3(-10.5, 5.0, 0.0), Vector3(13.0, 10.0, 3.0), sandstone)
            _add_landmark_box(parent, Vector3(10.5, 5.0, 0.0), Vector3(13.0, 10.0, 3.0), sandstone)
            _add_landmark_box(parent, Vector3(0.0, 8.6, 0.0), Vector3(8.0, 2.8, 3.0), sandstone)
            for x in [-13.0, -8.0, 8.0, 13.0]:
                _add_landmark_cylinder(parent, Vector3(x, 3.8, -2.2), 0.55, 0.72, 7.6, pale_stone, 12)
                _add_landmark_box(parent, Vector3(x, 7.9, -2.2), Vector3(1.7, 0.8, 1.7), sandstone)
            _add_landmark_box(parent, Vector3(0.0, 8.7, -2.0), Vector3(27.0, 1.2, 2.0), pale_stone)
            var pediment := CylinderMesh.new()
            pediment.top_radius = 0.05
            pediment.bottom_radius = 7.0
            pediment.height = 3.2
            pediment.radial_segments = 3
            _add_mesh(parent, pediment, Vector3(0.0, 10.8, -2.0), Vector3(1.0, 1.0, 0.55), sandstone)
            _add_landmark_box(parent, Vector3(0.0, 0.35, 8.0), Vector3(26.0, 0.7, 12.0), sandstone.darkened(0.08))
        "giza_pyramids":
            _add_landmark_box(parent, Vector3(0.0, 0.25, 0.0), Vector3(58.0, 0.5, 48.0), Color(0.55, 0.43, 0.29))
            _add_landmark_pyramid(parent, Vector3(-12.0, 7.5, 0.0), 13.0, 15.0, pale_stone)
            _add_landmark_pyramid(parent, Vector3(12.0, 5.0, -5.0), 9.0, 10.0, sandstone)
            _add_landmark_pyramid(parent, Vector3(0.0, 3.2, 13.0), 6.0, 6.4, Color(0.61, 0.52, 0.39))
        "paris_tower_bridge":
            _add_landmark_box(parent, Vector3(0.0, 0.5, 0.0), Vector3(42.0, 1.0, 32.0), Color(0.36, 0.34, 0.29))
            for x in [-4.5, 4.5]:
                _add_landmark_box(parent, Vector3(x, 7.0, 0.0), Vector3(1.1, 13.0, 1.1), steel)
                _add_landmark_box(parent, Vector3(x * 0.68, 12.0, 0.0), Vector3(1.0, 10.0, 1.0), steel)
            _add_landmark_box(parent, Vector3(0.0, 10.0, 0.0), Vector3(8.0, 1.0, 1.0), steel)
            _add_landmark_box(parent, Vector3(0.0, 17.0, 0.0), Vector3(4.5, 1.0, 1.0), steel)
            _add_landmark_cylinder(parent, Vector3(0.0, 23.0, 0.0), 0.12, 0.12, 10.0, steel, 8)
            _add_landmark_box(parent, Vector3(0.0, 1.8, 22.0), Vector3(42.0, 1.2, 5.0), pale_stone)
            for x in [-17.0, -8.5, 8.5, 17.0]:
                _add_landmark_box(parent, Vector3(x, 0.8, 22.0), Vector3(1.2, 3.0, 5.0), sandstone)
            _add_landmark_box(parent, Vector3(0.0, -0.15, 22.0), Vector3(48.0, 0.25, 13.0), water_color)
        "london_clock_bridge":
            _add_landmark_box(parent, Vector3(0.0, 12.0, 0.0), Vector3(7.0, 24.0, 7.0), pale_stone)
            _add_landmark_box(parent, Vector3(0.0, 25.0, 0.0), Vector3(9.0, 2.0, 9.0), sandstone)
            _add_landmark_cylinder(parent, Vector3(0.0, 17.0, -3.65), 2.0, 2.0, 0.45, Color(0.88, 0.82, 0.65), 24)
            _add_landmark_box(parent, Vector3(0.0, 28.0, 0.0), Vector3(5.0, 4.0, 5.0), dark_stone)
            _add_landmark_cylinder(parent, Vector3(0.0, 32.0, 0.0), 0.0, 2.6, 5.0, dark_stone, 4)
            _add_landmark_box(parent, Vector3(0.0, 1.5, 18.0), Vector3(46.0, 1.4, 7.0), pale_stone)
            for x in [-18.0, -6.0, 6.0, 18.0]:
                _add_landmark_box(parent, Vector3(x, 0.7, 18.0), Vector3(1.4, 3.0, 7.0), sandstone)
            _add_landmark_box(parent, Vector3(0.0, -0.1, 18.0), Vector3(52.0, 0.2, 16.0), water_color)
        "roman_forum":
            _add_landmark_box(parent, Vector3(0.0, 0.4, 0.0), Vector3(38.0, 0.8, 30.0), pale_stone)
            for x in [-13.0, -6.5, 6.5, 13.0]:
                for z in [-8.0, 8.0]:
                    _add_landmark_cylinder(parent, Vector3(x, 4.0, z), 0.48, 0.62, 7.2, Color(0.67, 0.59, 0.46), 12)
            _add_landmark_box(parent, Vector3(0.0, 8.0, -8.0), Vector3(30.0, 1.2, 2.0), sandstone)
            _add_landmark_box(parent, Vector3(0.0, 8.0, 8.0), Vector3(30.0, 1.2, 2.0), sandstone)
            _add_landmark_box(parent, Vector3(-17.0, 2.5, 0.0), Vector3(2.0, 5.0, 18.0), sandstone.darkened(0.12))
            _add_landmark_box(parent, Vector3(17.0, 2.5, 0.0), Vector3(2.0, 5.0, 18.0), sandstone.darkened(0.12))

func _add_landmark_box(parent: Node3D, at: Vector3, size: Vector3, color: Color) -> void:
    _add_box(parent, at, size, color)
    var body := StaticBody3D.new()
    body.name = "LandmarkCollision"
    body.position = at
    body.collision_layer = 1
    body.collision_mask = 1
    body.add_to_group("landmark_collision")
    var collision := CollisionShape3D.new()
    var box := BoxShape3D.new()
    box.size = size
    collision.shape = box
    body.add_child(collision)
    parent.add_child(body)

func _add_landmark_pyramid(parent: Node3D, at: Vector3, half_width: float, height: float, color: Color) -> void:
    var pyramid := CylinderMesh.new()
    pyramid.top_radius = 0.035
    pyramid.bottom_radius = half_width
    pyramid.height = height
    pyramid.radial_segments = 4
    pyramid.rings = 1
    _add_mesh(parent, pyramid, at, Vector3.ONE, color)
    var body := StaticBody3D.new()
    body.name = "LandmarkCollision"
    body.position = at
    body.collision_layer = 1
    body.collision_mask = 1
    body.add_to_group("landmark_collision")
    var collision := CollisionShape3D.new()
    var footprint := CylinderShape3D.new()
    footprint.radius = half_width * 0.72
    footprint.height = height
    collision.shape = footprint
    body.add_child(collision)
    parent.add_child(body)

func _add_landmark_cylinder(parent: Node3D, at: Vector3, top_radius: float, bottom_radius: float, height: float, color: Color, segments: int) -> void:
    var shape := CylinderMesh.new()
    shape.top_radius = top_radius
    shape.bottom_radius = bottom_radius
    shape.height = height
    shape.radial_segments = segments
    _add_mesh(parent, shape, at, Vector3.ONE, color)
    var body := StaticBody3D.new()
    body.name = "LandmarkCollision"
    body.position = at
    body.collision_layer = 1
    body.collision_mask = 1
    body.add_to_group("landmark_collision")
    var collision := CollisionShape3D.new()
    var cylinder := CylinderShape3D.new()
    cylinder.radius = maxf(top_radius, bottom_radius)
    cylinder.height = height
    collision.shape = cylinder
    body.add_child(collision)
    parent.add_child(body)

func _build_ecology_features(root: Node3D, biome_id: String, near_player: bool, rng: RandomNumberGenerator) -> void:
    var flower_habitat := biome_id in ["temperate_forest", "tropical_rainforest", "pine_forest", "grassland", "wetland", "river_valley", "oasis", "mangrove"]
    if flower_habitat:
        var flower_count := 4 if near_player else 1
        for index in range(flower_count):
            var at := Vector3(rng.randf_range(-region_size * 0.4, region_size * 0.4), 0.0, rng.randf_range(-region_size * 0.4, region_size * 0.4))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z)
            _make_flower(root, at, rng.randf_range(0.75, 1.2), biome_id)

    var frog_habitat := biome_id in ["wetland", "swamp", "mangrove", "river", "river_valley", "river_delta", "oasis"]
    if frog_habitat:
        var frog_count := 2 if near_player else 1
        for index in range(frog_count):
            var at := Vector3(rng.randf_range(-region_size * 0.32, region_size * 0.32), 0.0, rng.randf_range(-region_size * 0.32, region_size * 0.32))
            at.y = _height_at(root.global_position.x + at.x, root.global_position.z + at.z)
            _make_frog(root, at, rng.randf_range(0.8, 1.15))

func _make_flower(parent: Node3D, at: Vector3, scale_value: float, biome_id: String) -> void:
    var flower := Node3D.new()
    flower.name = "Wildflower"
    flower.position = at
    flower.add_to_group("flora")
    flower.add_to_group("flower")
    parent.add_child(flower)
    var stem := CylinderMesh.new()
    stem.top_radius = 0.022 * scale_value
    stem.bottom_radius = 0.035 * scale_value
    stem.height = 0.42 * scale_value
    _add_mesh(flower, stem, Vector3(0.0, stem.height * 0.5, 0.0), Vector3.ONE, Color(0.16, 0.31, 0.13))
    var petal_color := Color(0.82, 0.22, 0.34) if biome_id in ["temperate_forest", "grassland"] else Color(0.91, 0.78, 0.42)
    var petals := SphereMesh.new()
    petals.radius = 0.105 * scale_value
    petals.height = 0.14 * scale_value
    for petal_index in range(5):
        var angle := TAU * float(petal_index) / 5.0
        var petal_at := Vector3(cos(angle) * 0.095 * scale_value, 0.43 * scale_value, sin(angle) * 0.095 * scale_value)
        _add_mesh(flower, petals, petal_at, Vector3(1.0, 0.72, 1.0), petal_color)
    var center := SphereMesh.new()
    center.radius = 0.065 * scale_value
    center.height = 0.09 * scale_value
    _add_mesh(flower, center, Vector3(0.0, 0.46 * scale_value, 0.0), Vector3.ONE, Color(0.96, 0.72, 0.18))

func _make_frog(parent: Node3D, at: Vector3, scale_value: float) -> void:
    var frog := Node3D.new()
    frog.name = "Frog"
    frog.position = at + Vector3(0.0, 0.12 * scale_value, 0.0)
    frog.scale = Vector3.ONE * scale_value
    frog.add_to_group("small_fauna")
    frog.add_to_group("frog")
    parent.add_child(frog)
    var body := SphereMesh.new()
    body.radius = 0.2
    body.height = 0.28
    _add_mesh(frog, body, Vector3.ZERO, Vector3(1.35, 0.78, 1.55), Color(0.24, 0.48, 0.2))
    var eye := SphereMesh.new()
    eye.radius = 0.065
    eye.height = 0.13
    _add_mesh(frog, eye, Vector3(-0.13, 0.16, -0.12), Vector3.ONE, Color(0.91, 0.84, 0.55))
    _add_mesh(frog, eye, Vector3(0.13, 0.16, -0.12), Vector3.ONE, Color(0.91, 0.84, 0.55))

func _release_region_water_contacts(region_root: Node3D) -> void:
    for candidate in region_root.find_children("*", "Area3D", true, false):
        var water_area := candidate as Area3D
        if not is_instance_valid(water_area) or not water_area.is_in_group("water_volume"):
            continue
        var volume_id := water_area.get_instance_id()
        var tracked_bodies: Dictionary = _water_bodies_by_volume.get(volume_id, {})
        for body_reference in tracked_bodies.values():
            var body = body_reference.get_ref()
            if is_instance_valid(body) and body.has_method("exit_water"):
                body.exit_water(volume_id)
        _water_bodies_by_volume.erase(volume_id)
        # Also reconcile physics overlaps in case an enter signal was queued but not dispatched yet.
        for body in water_area.get_overlapping_bodies():
            if is_instance_valid(body) and body.has_method("exit_water"):
                body.exit_water(volume_id)

func _on_water_body_entered(body: Node3D, surface_y: float, volume_id: int) -> void:
    if not is_instance_valid(body):
        return
    var tracked_bodies: Dictionary = _water_bodies_by_volume.get(volume_id, {})
    tracked_bodies[body.get_instance_id()] = weakref(body)
    _water_bodies_by_volume[volume_id] = tracked_bodies
    if body.has_method("enter_water"):
        body.enter_water(surface_y, volume_id)

func _on_water_body_exited(body: Node3D, volume_id: int) -> void:
    var tracked_bodies: Dictionary = _water_bodies_by_volume.get(volume_id, {})
    if is_instance_valid(body):
        tracked_bodies.erase(body.get_instance_id())
    if tracked_bodies.is_empty():
        _water_bodies_by_volume.erase(volume_id)
    else:
        _water_bodies_by_volume[volume_id] = tracked_bodies
    if is_instance_valid(body) and body.has_method("exit_water"):
        body.exit_water(volume_id)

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
