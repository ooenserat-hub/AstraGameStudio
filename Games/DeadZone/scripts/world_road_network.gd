extends Node3D
class_name AfterfallWorldRoadNetwork

const ROAD_WIDTH := 6.0
const ROAD_SURFACE_OFFSET := 0.18
const INTERSECTION_LAYER_OFFSET := 0.025
const SAMPLES_PER_REGION := 32
const ROAD_CELL_INTERVAL := 3

var _cell := Vector2i.ZERO
var _region_size := 256.0
var _height_sampler: Callable
var _road_mesh: ArrayMesh
var _collision_body: StaticBody3D
var _segment_count := 0
var _graph_nodes: Dictionary = {}
var _graph_edges: Array[Dictionary] = []

func configure(cell: Vector2i, region_size: float, height_sampler: Callable, collision_enabled: bool) -> void:
    _cell = cell
    _region_size = region_size
    _height_sampler = height_sampler
    _build_network()
    set_collision_enabled(collision_enabled)

func get_segment_count() -> int:
    return _segment_count

func get_road_mesh() -> ArrayMesh:
    return _road_mesh

func get_navigation_graph() -> Dictionary:
    return {
        "nodes": _graph_nodes.duplicate(true),
        "edges": _graph_edges.duplicate(true)
    }

func set_collision_enabled(enabled: bool) -> void:
    if not is_inside_tree():
        return
    if enabled:
        if is_instance_valid(_collision_body):
            return
        if not is_instance_valid(_road_mesh) or _segment_count == 0:
            return
        _collision_body = StaticBody3D.new()
        _collision_body.name = "RoadCollision"
        _collision_body.collision_layer = 1
        _collision_body.collision_mask = 1
        var shape_node := CollisionShape3D.new()
        shape_node.name = "RoadCollisionShape"
        shape_node.shape = _road_mesh.create_trimesh_shape()
        _collision_body.add_child(shape_node)
        add_child(_collision_body)
    elif is_instance_valid(_collision_body):
        remove_child(_collision_body)
        _collision_body.free()
        _collision_body = null

func _build_network() -> void:
    _segment_count = 0
    _graph_nodes.clear()
    _graph_edges.clear()
    var surface := SurfaceTool.new()
    surface.begin(Mesh.PRIMITIVE_TRIANGLES)
    var half := _region_size * 0.5
    if posmod(_cell.y, ROAD_CELL_INTERVAL) == 0:
        _append_horizontal_road(surface, half)
        _build_horizontal_graph()
        _segment_count += 1
    if posmod(_cell.x, ROAD_CELL_INTERVAL) == 0:
        _append_vertical_road(surface, half)
        _build_vertical_graph()
        _segment_count += 1
    if _segment_count == 0:
        _road_mesh = null
        return
    _road_mesh = surface.commit()
    _road_mesh.surface_set_material(0, _make_road_material())

func _build_horizontal_graph() -> void:
    var world_z := (float(_cell.y) + 0.5) * _region_size
    var center_x := (float(_cell.x) + 0.5) * _region_size
    var west_id := "road:ew:%d:%d" % [_cell.y, _cell.x]
    var center_id := "road:junction:%d:%d" % [_cell.x, _cell.y]
    var east_id := "road:ew:%d:%d" % [_cell.y, _cell.x + 1]
    var west_position := Vector3(float(_cell.x) * _region_size, float(_height_sampler.call(float(_cell.x) * _region_size, world_z)) + ROAD_SURFACE_OFFSET, world_z)
    var center_position := Vector3(center_x, float(_height_sampler.call(center_x, world_z)) + ROAD_SURFACE_OFFSET + INTERSECTION_LAYER_OFFSET, world_z)
    var east_position := Vector3(float(_cell.x + 1) * _region_size, float(_height_sampler.call(float(_cell.x + 1) * _region_size, world_z)) + ROAD_SURFACE_OFFSET, world_z)
    _add_graph_node(west_id, west_position)
    _add_graph_node(center_id, center_position)
    _add_graph_node(east_id, east_position)
    _add_graph_edge(west_id, center_id)
    _add_graph_edge(center_id, east_id)

func _build_vertical_graph() -> void:
    var world_x := (float(_cell.x) + 0.5) * _region_size
    var center_z := (float(_cell.y) + 0.5) * _region_size
    var north_id := "road:ns:%d:%d" % [_cell.x, _cell.y]
    var center_id := "road:junction:%d:%d" % [_cell.x, _cell.y]
    var south_id := "road:ns:%d:%d" % [_cell.x, _cell.y + 1]
    var north_position := Vector3(world_x, float(_height_sampler.call(world_x, float(_cell.y) * _region_size)) + ROAD_SURFACE_OFFSET + INTERSECTION_LAYER_OFFSET, float(_cell.y) * _region_size)
    var center_position := Vector3(world_x, float(_height_sampler.call(world_x, center_z)) + ROAD_SURFACE_OFFSET + INTERSECTION_LAYER_OFFSET, center_z)
    var south_position := Vector3(world_x, float(_height_sampler.call(world_x, float(_cell.y + 1) * _region_size)) + ROAD_SURFACE_OFFSET + INTERSECTION_LAYER_OFFSET, float(_cell.y + 1) * _region_size)
    _add_graph_node(north_id, north_position)
    _add_graph_node(center_id, center_position)
    _add_graph_node(south_id, south_position)
    _add_graph_edge(north_id, center_id)
    _add_graph_edge(center_id, south_id)

func _add_graph_node(node_id: String, world_position: Vector3) -> void:
    if not _graph_nodes.has(node_id):
        _graph_nodes[node_id] = {"id": node_id, "position": world_position}

func _add_graph_edge(from_id: String, to_id: String) -> void:
    var from_position: Vector3 = _graph_nodes[from_id]["position"]
    var to_position: Vector3 = _graph_nodes[to_id]["position"]
    _graph_edges.append({
        "id": from_id + "->" + to_id,
        "from": from_id,
        "to": to_id,
        "distance_meters": from_position.distance_to(to_position)
    })

func _append_horizontal_road(surface: SurfaceTool, half: float) -> void:
    var step := _region_size / float(SAMPLES_PER_REGION)
    for index in range(SAMPLES_PER_REGION):
        var x0 := -half + float(index) * step
        var x1 := x0 + step
        var z := 0.0
        var world_x0 := (float(_cell.x) + 0.5) * _region_size + x0
        var world_x1 := (float(_cell.x) + 0.5) * _region_size + x1
        var world_z := (float(_cell.y) + 0.5) * _region_size
        var world_z_left := world_z - ROAD_WIDTH * 0.5
        var world_z_right := world_z + ROAD_WIDTH * 0.5
        var y0_left := float(_height_sampler.call(world_x0, world_z_left)) + ROAD_SURFACE_OFFSET
        var y0_right := float(_height_sampler.call(world_x0, world_z_right)) + ROAD_SURFACE_OFFSET
        var y1_left := float(_height_sampler.call(world_x1, world_z_left)) + ROAD_SURFACE_OFFSET
        var y1_right := float(_height_sampler.call(world_x1, world_z_right)) + ROAD_SURFACE_OFFSET
        _append_quad(surface,
            Vector3(x0, y0_left, z - ROAD_WIDTH * 0.5),
            Vector3(x0, y0_right, z + ROAD_WIDTH * 0.5),
            Vector3(x1, y1_left, z - ROAD_WIDTH * 0.5),
            Vector3(x1, y1_right, z + ROAD_WIDTH * 0.5))

func _append_vertical_road(surface: SurfaceTool, half: float) -> void:
    var step := _region_size / float(SAMPLES_PER_REGION)
    for index in range(SAMPLES_PER_REGION):
        var z0 := -half + float(index) * step
        var z1 := z0 + step
        var x := 0.0
        var world_x := (float(_cell.x) + 0.5) * _region_size
        var world_x_left := world_x - ROAD_WIDTH * 0.5
        var world_x_right := world_x + ROAD_WIDTH * 0.5
        var world_z0 := (float(_cell.y) + 0.5) * _region_size + z0
        var world_z1 := (float(_cell.y) + 0.5) * _region_size + z1
        var intersection_offset := INTERSECTION_LAYER_OFFSET
        var y0_left := float(_height_sampler.call(world_x_left, world_z0)) + ROAD_SURFACE_OFFSET + intersection_offset
        var y0_right := float(_height_sampler.call(world_x_right, world_z0)) + ROAD_SURFACE_OFFSET + intersection_offset
        var y1_left := float(_height_sampler.call(world_x_left, world_z1)) + ROAD_SURFACE_OFFSET + intersection_offset
        var y1_right := float(_height_sampler.call(world_x_right, world_z1)) + ROAD_SURFACE_OFFSET + intersection_offset
        _append_quad(surface,
            Vector3(x - ROAD_WIDTH * 0.5, y0_left, z0),
            Vector3(x - ROAD_WIDTH * 0.5, y1_left, z1),
            Vector3(x + ROAD_WIDTH * 0.5, y0_right, z0),
            Vector3(x + ROAD_WIDTH * 0.5, y1_right, z1))

func _append_quad(surface: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3) -> void:
    surface.set_normal(Vector3.UP)
    surface.add_vertex(a)
    surface.set_normal(Vector3.UP)
    surface.add_vertex(b)
    surface.set_normal(Vector3.UP)
    surface.add_vertex(c)
    surface.set_normal(Vector3.UP)
    surface.add_vertex(c)
    surface.set_normal(Vector3.UP)
    surface.add_vertex(b)
    surface.set_normal(Vector3.UP)
    surface.add_vertex(d)

func _make_road_material() -> StandardMaterial3D:
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.105, 0.11, 0.105)
    material.roughness = 0.96
    return material
