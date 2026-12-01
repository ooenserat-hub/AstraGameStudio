extends Node3D

const PLAYER_SCRIPT = preload("res://scripts/player.gd")
const INFECTED_SCRIPT = preload("res://scripts/infected.gd")
const SCRAP_SCRIPT = preload("res://scripts/scrap_pickup.gd")
const TOUCH_SCRIPT = preload("res://scripts/touch_controls.gd")

var player: CharacterBody3D
var camera: Camera3D
var hud: CanvasLayer
var wave := 0
var spawned := 0
var defeated := 0
var spawn_timer := 2.0
var game_over := false

func _ready() -> void:
    _configure_input()
    _build_world()
    _build_player()
    _build_camera()
    _build_hud()
    _start_wave()

func _process(delta: float) -> void:
    if game_over:
        return
    if is_instance_valid(player) and is_instance_valid(camera):
        var desired := player.global_position + Vector3(0, 25, 19)
        camera.global_position = camera.global_position.lerp(desired, minf(1.0, delta * 5.0))
        camera.look_at(player.global_position, Vector3.UP)
    spawn_timer -= delta
    if spawned < wave * 3 and spawn_timer <= 0.0:
        _spawn_infected()
        spawned += 1
        spawn_timer = maxf(0.75, 2.3 - wave * 0.12)
    if defeated >= wave * 3 and get_tree().get_nodes_in_group("infected").is_empty():
        _start_wave()

func _configure_input() -> void:
    _bind_key("move_forward", KEY_W)
    _bind_key("move_forward", KEY_UP)
    _bind_key("move_back", KEY_S)
    _bind_key("move_back", KEY_DOWN)
    _bind_key("move_left", KEY_A)
    _bind_key("move_left", KEY_LEFT)
    _bind_key("move_right", KEY_D)
    _bind_key("move_right", KEY_RIGHT)
    _bind_key("attack", KEY_SPACE)
    _bind_key("attack", KEY_J)

func _bind_key(action: StringName, keycode: Key) -> void:
    if not InputMap.has_action(action):
        InputMap.add_action(action)
    var event := InputEventKey.new()
    event.physical_keycode = keycode
    InputMap.action_add_event(action, event)

func _build_world() -> void:
    var world := WorldEnvironment.new()
    var env := Environment.new()
    env.background_mode = Environment.BG_COLOR
    env.background_color = Color(0.025, 0.035, 0.04)
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    env.ambient_light_color = Color(0.22, 0.28, 0.3)
    env.ambient_light_energy = 0.55
    env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
    env.fog_enabled = true
    env.fog_light_color = Color(0.17, 0.22, 0.21)
    env.fog_density = 0.018
    world.environment = env
    add_child(world)

    var sun := DirectionalLight3D.new()
    sun.rotation_degrees = Vector3(-48, -32, 0)
    sun.light_color = Color(0.72, 0.79, 0.76)
    sun.light_energy = 0.72
    sun.shadow_enabled = true
    add_child(sun)

    _add_box(self, Vector3(0, -0.35, 0), Vector3(42, 0.7, 42), Color(0.16, 0.2, 0.17), true)
    _add_box(self, Vector3(0, 1.0, -21), Vector3(42, 2.0, 0.8), Color(0.12, 0.16, 0.14), true)
    _add_box(self, Vector3(0, 1.0, 21), Vector3(42, 2.0, 0.8), Color(0.12, 0.16, 0.14), true)
    _add_box(self, Vector3(-21, 1.0, 0), Vector3(0.8, 2.0, 42), Color(0.12, 0.16, 0.14), true)
    _add_box(self, Vector3(21, 1.0, 0), Vector3(0.8, 2.0, 42), Color(0.12, 0.16, 0.14), true)
    _build_ruins()
    _build_forest_edge()
    _build_lighting_props()

func _build_ruins() -> void:
    var concrete := Color(0.25, 0.29, 0.28)
    var dark := Color(0.095, 0.13, 0.13)
    _add_box(self, Vector3(-7, 1.2, -7), Vector3(8, 2.4, 0.8), concrete, true)
    _add_box(self, Vector3(-11, 1.2, -3), Vector3(0.8, 2.4, 8), concrete, true)
    _add_box(self, Vector3(8, 1.0, -8), Vector3(7, 2.0, 0.7), dark, true)
    _add_box(self, Vector3(11, 1.0, -4), Vector3(0.7, 2.0, 7), concrete, true)
    _add_box(self, Vector3(7, 0.7, 7), Vector3(9, 1.4, 0.8), dark, true)
    _add_box(self, Vector3(-8, 0.8, 8), Vector3(0.8, 1.6, 8), concrete, true)
    for index in range(12):
        var x := -13.0 + float(index % 4) * 8.5
        var z := -12.0 + float(index / 4) * 12.0
        if absf(x) < 4.0 and absf(z) < 4.0:
            continue
        _add_box(self, Vector3(x, 0.25, z), Vector3(1.1, 0.5, 1.1), Color(0.31, 0.34, 0.31), true)

func _build_forest_edge() -> void:
    for index in range(28):
        var angle := TAU * float(index) / 28.0
        var radius := 18.0 + float(index % 3) * 1.5
        var at := Vector3(cos(angle) * radius, 0, sin(angle) * radius)
        _make_tree(at, 0.85 + float(index % 4) * 0.16)

func _make_tree(at: Vector3, scale_value: float) -> void:
    _add_box(self, at + Vector3(0, 1.0 * scale_value, 0), Vector3(0.48, 2.0, 0.48) * scale_value, Color(0.24, 0.18, 0.13), true)
    var crown := MeshInstance3D.new()
    var mesh := SphereMesh.new()
    mesh.radius = 1.65 * scale_value
    mesh.height = 3.2 * scale_value
    crown.mesh = mesh
    crown.position = at + Vector3(0, 3.0 * scale_value, 0)
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.12, 0.22, 0.17)
    material.roughness = 1.0
    crown.material_override = material
    add_child(crown)

func _build_lighting_props() -> void:
    for at in [Vector3(-4, 0, -4), Vector3(5, 0, 4), Vector3(0, 0, -12)]:
        var lamp := OmniLight3D.new()
        lamp.position = at + Vector3(0, 2.4, 0)
        lamp.light_color = Color(0.95, 0.43, 0.16)
        lamp.light_energy = 1.6
        lamp.omni_range = 6.0
        add_child(lamp)
        _add_box(self, at + Vector3(0, 1.2, 0), Vector3(0.12, 2.4, 0.12), Color(0.18, 0.19, 0.18), false)

func _add_box(parent: Node3D, at: Vector3, size: Vector3, color: Color, collidable: bool) -> MeshInstance3D:
    var mesh := BoxMesh.new()
    mesh.size = size
    var instance := MeshInstance3D.new()
    instance.mesh = mesh
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.roughness = 0.88
    instance.material_override = material
    instance.position = at
    parent.add_child(instance)
    if collidable:
        var body := StaticBody3D.new()
        body.position = at
        var shape := CollisionShape3D.new()
        var box := BoxShape3D.new()
        box.size = size
        shape.shape = box
        body.add_child(shape)
        parent.add_child(body)
    return instance

func _build_player() -> void:
    player = CharacterBody3D.new()
    player.set_script(PLAYER_SCRIPT)
    player.position = Vector3(0, 0.95, 0)
    add_child(player)
    player.connect("health_changed", Callable(self, "_on_health_changed"))
    player.connect("scrap_changed", Callable(self, "_on_scrap_changed"))
    player.connect("player_died", Callable(self, "_on_player_died"))

func _build_camera() -> void:
    camera = Camera3D.new()
    camera.position = Vector3(0, 25, 19)
    camera.rotation_degrees = Vector3(-52, 0, 0)
    camera.current = true
    camera.fov = 52
    add_child(camera)
    camera.global_position = player.global_position + Vector3(0, 25, 19)
    camera.look_at(player.global_position, Vector3.UP)

func _build_hud() -> void:
    hud = CanvasLayer.new()
    add_child(hud)
    var panel := PanelContainer.new()
    panel.position = Vector2(22, 20)
    panel.custom_minimum_size = Vector2(360, 102)
    hud.add_child(panel)
    var stack := VBoxContainer.new()
    panel.add_child(stack)
    var title := Label.new()
    title.text = "AFTERFALL  /  SURVIVAL PROTOCOL"
    title.add_theme_font_size_override("font_size", 18)
    stack.add_child(title)
    var stats := Label.new()
    stats.name = "Stats"
    stats.text = "VITALS  100   //   SCRAP  0   //   WAVE  1"
    stats.add_theme_color_override("font_color", Color(0.7, 0.84, 0.76))
    stack.add_child(stats)
    var hint := Label.new()
    hint.text = "WASD MOVE   •   SPACE / J STRIKE"
    hint.add_theme_font_size_override("font_size", 12)
    stack.add_child(hint)
    var touch_controls := Control.new()
    touch_controls.set_script(TOUCH_SCRIPT)
    hud.add_child(touch_controls)

func _start_wave() -> void:
    wave += 1
    spawned = 0
    defeated = 0
    spawn_timer = 1.5
    _update_hud()

func _spawn_infected() -> void:
    var enemy := CharacterBody3D.new()
    enemy.set_script(INFECTED_SCRIPT)
    var angle := randf() * TAU
    var distance := randf_range(13.0, 17.0)
    enemy.position = player.global_position + Vector3(cos(angle) * distance, 0.85, sin(angle) * distance)
    enemy.set("target", player)
    enemy.set("move_speed", float(enemy.get("move_speed")) + minf(0.65, wave * 0.035))
    enemy.connect("defeated", Callable(self, "_on_infected_defeated"))
    add_child(enemy)

func _on_infected_defeated(at: Vector3) -> void:
    defeated += 1
    var pickup := Area3D.new()
    pickup.set_script(SCRAP_SCRIPT)
    pickup.position = at
    add_child(pickup)
    _update_hud()

func _on_health_changed(_current: int, _maximum: int) -> void:
    _update_hud()

func _on_scrap_changed(_total: int) -> void:
    _update_hud()

func _on_player_died() -> void:
    game_over = true
    var overlay := ColorRect.new()
    overlay.color = Color(0.02, 0.025, 0.03, 0.82)
    overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    hud.add_child(overlay)
    var label := Label.new()
    label.text = "SIGNAL LOST\nSECTOR OVERRUN"
    label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    label.add_theme_font_size_override("font_size", 38)
    overlay.add_child(label)

func _update_hud() -> void:
    if hud == null or player == null:
        return
    var stats := hud.get_node_or_null("PanelContainer/VBoxContainer/Stats")
    if stats:
        stats.text = "VITALS  %03d   //   SCRAP  %03d   //   WAVE  %02d" % [int(player.get("health")), int(player.get("scrap")), wave]
