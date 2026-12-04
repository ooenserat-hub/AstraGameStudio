extends Node3D

const PLAYER_SCRIPT = preload("res://scripts/player.gd")
const INFECTED_SCRIPT = preload("res://scripts/infected.gd")
const SCRAP_SCRIPT = preload("res://scripts/scrap_pickup.gd")
const TOUCH_SCRIPT = preload("res://scripts/touch_controls.gd")
const GROUND_VEHICLE_SCRIPT = preload("res://scripts/ground_vehicle.gd")
const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")
const WEAPON_PICKUP_SCRIPT = preload("res://scripts/weapon_pickup.gd")

var player: CharacterBody3D
var camera: Camera3D
var hud: CanvasLayer
var wave := 0
var spawned := 0
var defeated := 0
var spawn_timer := 2.0
var game_over := false
var performance_panel: PanelContainer
var performance_label: Label
var performance_toggle_button: Button
var performance_visible := false
var performance_refresh_timer := 0.0

func _ready() -> void:
    _configure_input()
    _build_world()
    _spawn_weapon_pickups()
    _build_player()
    _spawn_ground_vehicle()
    _build_camera()
    _build_hud()
    _start_wave()

func _process(delta: float) -> void:
    _update_performance_overlay(delta)
    if game_over:
        return
    if is_instance_valid(player) and is_instance_valid(camera):
        # Close, human-scale third-person follow camera (GTA/Fortnite framing).
        # The camera stays behind the survivor and frames the full body at ground level.
        var rear := player.global_basis.z.normalized()
        var desired := player.global_position + Vector3.UP * 2.65 + rear * 5.25
        camera.global_position = camera.global_position.lerp(desired, 1.0 - exp(-delta * 8.0))
        camera.look_at(player.global_position + Vector3.UP * 1.15, Vector3.UP)
    spawn_timer -= delta
    if spawned < wave * 3 and spawn_timer <= 0.0:
        _spawn_infected()
        spawned += 1
        spawn_timer = maxf(0.75, 2.3 - wave * 0.12)
    if defeated >= wave * 3 and get_tree().get_nodes_in_group("infected").is_empty():
        _start_wave()

func _unhandled_input(event: InputEvent) -> void:
    if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F3:
        _toggle_performance_overlay()
        get_viewport().set_input_as_handled()

func _configure_input() -> void:
    _bind_key("move_forward", KEY_W)
    _bind_key("move_forward", KEY_UP)
    _bind_key("move_back", KEY_S)
    _bind_key("move_back", KEY_DOWN)
    _bind_key("move_left", KEY_A)
    _bind_key("move_left", KEY_LEFT)
    _bind_key("move_right", KEY_D)
    _bind_key("move_right", KEY_RIGHT)
    _bind_key("attack", KEY_J)
    _bind_key("jump", KEY_SPACE)
    _bind_key("traversal_action", KEY_X)
    _bind_key("traversal_descend", KEY_C)
    _bind_key("traversal_dive", KEY_V)
    _bind_key("deploy_parachute", KEY_P)
    _bind_key("sprint", KEY_SHIFT)
    _bind_key("use_food", KEY_F)
    _bind_key("use_water", KEY_R)
    _bind_key("fire_weapon", KEY_K)
    _bind_key("reload_weapon", KEY_Q)
    _bind_key("weapon_next", KEY_E)
    _bind_key("weapon_previous", KEY_Z)
    _bind_key("vehicle_interact", KEY_G)
    for aim_action in ["aim_left", "aim_right", "aim_up", "aim_down"]:
        if not InputMap.has_action(aim_action):
            InputMap.add_action(aim_action)

    var mouse_fire := InputEventMouseButton.new()
    mouse_fire.button_index = MOUSE_BUTTON_LEFT
    InputMap.action_add_event("fire_weapon", mouse_fire)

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

    # RegionStreamer owns terrain and collision; do not create a boxed arena here.
    _build_ruins()
    _build_forest_edge()
    _build_lighting_props()

func _spawn_weapon_pickups() -> void:
    _add_weapon_pickup(Vector3(-14.0, 0.0, 4.0), "pump_shotgun", "", 18, "SHOTGUN CACHE")
    _add_weapon_pickup(Vector3(14.0, 0.0, 4.0), "bolt_sniper", "", 10, "PRECISION CACHE")
    _add_weapon_pickup(Vector3(0.0, 0.0, 14.0), "", "assault_rifle", 45, "RIFLE AMMO")
    _add_weapon_pickup(Vector3(0.0, 0.0, -14.0), "", "pistol", 24, "SIDEARM AMMO")

func _add_weapon_pickup(at: Vector3, weapon_id: String, ammo_class: String, amount: int, label: String) -> void:
    var pickup := Area3D.new()
    pickup.set_script(WEAPON_PICKUP_SCRIPT)
    pickup.set("weapon_id", weapon_id)
    pickup.set("ammo_class", ammo_class)
    pickup.set("amount", amount)
    pickup.set("pickup_label", label)
    pickup.position = at
    add_child(pickup)

func _build_ruins() -> void:
    var concrete := Color(0.25, 0.29, 0.28)
    var dark := Color(0.095, 0.13, 0.13)
    _add_box(self, Vector3(-7, 1.2, -7), Vector3(8, 2.4, 0.8), concrete, true, &"climbable")
    _add_box(self, Vector3(-11, 1.2, -3), Vector3(0.8, 2.4, 8), concrete, true, &"climbable")
    _add_box(self, Vector3(8, 1.0, -8), Vector3(7, 2.0, 0.7), dark, true, &"rappel_anchor")
    _add_box(self, Vector3(11, 1.0, -4), Vector3(0.7, 2.0, 7), concrete, true)
    _add_box(self, Vector3(7, 0.7, 7), Vector3(9, 1.4, 0.8), dark, true)
    _add_box(self, Vector3(-8, 0.8, 8), Vector3(0.8, 1.6, 8), concrete, true)
    _add_traversal_anchor(Vector3(0.0, 2.5, -3.0), &"zipline_anchor", Vector3(18.0, 1.0, 18.0))
    _add_traversal_anchor(Vector3(-7.0, 4.0, -7.0), &"fast_rope_anchor")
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

func _add_traversal_anchor(at: Vector3, traversal_group: StringName, endpoint: Vector3 = Vector3.ZERO) -> void:
    var anchor := StaticBody3D.new()
    anchor.name = "TraversalAnchor_" + String(traversal_group)
    anchor.position = at
    anchor.add_to_group(traversal_group)
    anchor.add_to_group("traversal_anchor")
    var anchor_type := "climb" if traversal_group == &"climbable" else String(traversal_group).trim_suffix("_anchor")
    anchor.set_meta("traversal_type", anchor_type)
    if traversal_group == &"zipline_anchor":
        anchor.set_meta("zipline_end", endpoint)
    var collision := CollisionShape3D.new()
    var sphere := SphereShape3D.new()
    sphere.radius = 0.65
    collision.shape = sphere
    anchor.add_child(collision)
    var marker := MeshInstance3D.new()
    var marker_mesh := SphereMesh.new()
    marker_mesh.radius = 0.38
    marker_mesh.height = 0.76
    marker.mesh = marker_mesh
    var marker_material := StandardMaterial3D.new()
    marker_material.albedo_color = Color(0.92, 0.58, 0.18)
    marker_material.emission_enabled = true
    marker_material.emission = Color(0.48, 0.18, 0.04)
    marker.material_override = marker_material
    anchor.add_child(marker)
    add_child(anchor)

func _add_box(parent: Node3D, at: Vector3, size: Vector3, color: Color, collidable: bool, traversal_group: StringName = &"") -> MeshInstance3D:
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
        if not traversal_group.is_empty():
            body.add_to_group(traversal_group)
            body.add_to_group("traversal_anchor")
            var anchor_type := "climb" if traversal_group == &"climbable" else String(traversal_group).trim_suffix("_anchor")
            body.set_meta("traversal_type", anchor_type)
        parent.add_child(body)
    return instance

func _build_player() -> void:
    player = CharacterBody3D.new()
    player.set_script(PLAYER_SCRIPT)
    player.configure_character(CHARACTER_FACTORY.hero(0))
    player.position = Vector3(0, 0.95, 0)
    add_child(player)
    player.connect("health_changed", Callable(self, "_on_health_changed"))
    player.connect("scrap_changed", Callable(self, "_on_scrap_changed"))
    player.connect("survival_changed", Callable(self, "_on_survival_changed"))
    player.connect("weapon_changed", Callable(self, "_on_weapon_changed"))
    player.connect("weapon_shot", Callable(self, "_on_weapon_shot"))
    player.connect("player_died", Callable(self, "_on_player_died"))

func _spawn_ground_vehicle() -> void:
    var vehicle := CharacterBody3D.new()
    vehicle.set_script(GROUND_VEHICLE_SCRIPT)
    vehicle.name = "FieldUtilityVehicle"
    vehicle.position = Vector3(-3.5, 0.72, 8.0)
    vehicle.set_meta("vehicle_class", "light_utility")
    add_child(vehicle)

func _build_camera() -> void:
    camera = Camera3D.new()
    camera.position = Vector3(0, 2.65, 5.25)
    camera.rotation_degrees = Vector3(-12, 0, 0)
    camera.current = true
    camera.fov = 62
    add_child(camera)
    camera.global_position = player.global_position + Vector3.UP * 2.65 + player.global_basis.z.normalized() * 5.25
    camera.look_at(player.global_position + Vector3.UP * 1.15, Vector3.UP)

func _build_hud() -> void:
    hud = CanvasLayer.new()
    add_child(hud)
    var panel := PanelContainer.new()
    panel.position = Vector2(22, 20)
    panel.custom_minimum_size = Vector2(460, 176)
    hud.add_child(panel)
    var stack := VBoxContainer.new()
    panel.add_child(stack)
    var title := Label.new()
    title.text = "DEAD ZONE  /  ZOMBIE SURVIVAL"
    title.add_theme_font_size_override("font_size", 18)
    stack.add_child(title)
    var stats := Label.new()
    stats.name = "Stats"
    stats.text = "HP 100  FOOD 100  WATER 100  STAMINA 100\nTEMP 37.0 C  FATIGUE 0  RATIONS 3/3"
    stats.add_theme_color_override("font_color", Color(0.7, 0.84, 0.76))
    stack.add_child(stats)
    var weapon_stats := Label.new()
    weapon_stats.name = "WeaponStats"
    weapon_stats.text = "WEAPON SERVICE PISTOL  |  12 / 48"
    weapon_stats.add_theme_color_override("font_color", Color(0.92, 0.76, 0.48))
    stack.add_child(weapon_stats)
    var traversal_status := Label.new()
    traversal_status.name = "TraversalStatus"
    traversal_status.text = "TRAVERSAL GROUND"
    traversal_status.add_theme_color_override("font_color", Color(0.55, 0.78, 0.9))
    stack.add_child(traversal_status)
    var hit_marker := Label.new()
    hit_marker.name = "HitMarker"
    hit_marker.text = "âœ•"
    hit_marker.visible = false
    hit_marker.add_theme_font_size_override("font_size", 30)
    hit_marker.add_theme_color_override("font_color", Color(1.0, 0.78, 0.34))
    hit_marker.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
    hit_marker.position = Vector2(-12.0, -18.0)
    hud.add_child(hit_marker)
    var hero_select := OptionButton.new()
    hero_select.name = "HeroSelect"
    hero_select.add_item("SELECT OPERATIVE")
    for hero_data in CHARACTER_FACTORY.HEROES:
        hero_select.add_item(String(hero_data.name) + " / " + String(hero_data.role))
    hero_select.select(1)
    hero_select.item_selected.connect(_on_hero_selected)
    stack.add_child(hero_select)
    var hint := Label.new()
    hint.text = "WASD MOVE / DRIVE â€¢ G ENTER / EXIT VEHICLE â€¢ SPACE JUMP â€¢ J MELEE â€¢ X CLIMB / ROPE â€¢ P PARACHUTE â€¢ K FIRE â€¢ Q RELOAD"
    hint.add_theme_font_size_override("font_size", 12)
    stack.add_child(hint)
    var touch_controls := Control.new()
    touch_controls.set_script(TOUCH_SCRIPT)
    hud.add_child(touch_controls)
    _build_performance_overlay()
    _build_performance_toggle()

func _build_performance_toggle() -> void:
    performance_toggle_button = Button.new()
    performance_toggle_button.name = "PerformanceToggle"
    performance_toggle_button.text = "PERF"
    performance_toggle_button.tooltip_text = "Show performance metrics"
    performance_toggle_button.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
    performance_toggle_button.position = Vector2(-104.0, 18.0)
    performance_toggle_button.custom_minimum_size = Vector2(82.0, 42.0)
    performance_toggle_button.focus_mode = Control.FOCUS_NONE
    performance_toggle_button.pressed.connect(_toggle_performance_overlay)
    hud.add_child(performance_toggle_button)

func _toggle_performance_overlay() -> void:
    performance_visible = not performance_visible
    if is_instance_valid(performance_panel):
        performance_panel.visible = performance_visible
    if is_instance_valid(performance_toggle_button):
        performance_toggle_button.text = "CLOSE" if performance_visible else "PERF"
        performance_toggle_button.tooltip_text = "Hide performance metrics" if performance_visible else "Show performance metrics"

func _build_performance_overlay() -> void:
    performance_panel = PanelContainer.new()
    performance_panel.name = "PerformanceOverlay"
    performance_panel.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
    performance_panel.position = Vector2(-300.0, 18.0)
    performance_panel.custom_minimum_size = Vector2(282.0, 116.0)
    performance_panel.visible = false
    hud.add_child(performance_panel)
    var stack := VBoxContainer.new()
    performance_panel.add_child(stack)
    var heading := Label.new()
    heading.text = "PERFORMANCE / F3 TO HIDE"
    heading.add_theme_font_size_override("font_size", 12)
    stack.add_child(heading)
    performance_label = Label.new()
    performance_label.name = "Metrics"
    performance_label.add_theme_font_size_override("font_size", 12)
    performance_label.add_theme_color_override("font_color", Color(0.66, 0.88, 0.76))
    performance_label.text = "FPS --  CPU -- ms\nRAM -- MB  OBJECTS --\nDRAW CALLS --  ENEMIES --"
    stack.add_child(performance_label)

func _update_performance_overlay(delta: float) -> void:
    if not performance_visible or not is_instance_valid(performance_label):
        return
    performance_refresh_timer -= delta
    if performance_refresh_timer > 0.0:
        return
    performance_refresh_timer = 0.5
    var fps := Engine.get_frames_per_second()
    var cpu_ms := Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0
    var memory_mb := Performance.get_monitor(Performance.MEMORY_STATIC) / (1024.0 * 1024.0)
    var objects := int(Performance.get_monitor(Performance.OBJECT_COUNT))
    var draw_calls := int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
    var enemies := get_tree().get_nodes_in_group("infected").size()
    performance_label.text = "FPS %03d  CPU %.1f ms\nRAM %.0f MB  OBJECTS %d\nDRAW CALLS %d  ENEMIES %d" % [fps, cpu_ms, memory_mb, objects, draw_calls, enemies]

func _start_wave() -> void:
    wave += 1
    spawned = 0
    defeated = 0
    spawn_timer = 1.5
    _update_hud()

func _spawn_infected() -> void:
    var enemy := CharacterBody3D.new()
    enemy.set_script(INFECTED_SCRIPT)
    var roster_index := posmod(wave * 3 + spawned, CHARACTER_FACTORY.ENEMIES.size())
    enemy.configure_character(CHARACTER_FACTORY.enemy(roster_index))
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

func _on_survival_changed(_state: Dictionary) -> void:
    _update_hud()

func _on_weapon_changed(_state: Dictionary) -> void:
    _update_hud()

func _on_weapon_shot(hit: bool) -> void:
    if not hit or hud == null:
        return
    var marker := hud.get_node_or_null("HitMarker")
    if marker == null:
        return
    marker.visible = true
    var tween := create_tween()
    tween.tween_interval(0.11)
    tween.tween_callback(func(): marker.visible = false)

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
        var state: Dictionary = player.get_survival_state()
        stats.text = "HP %03d  FOOD %03d  WATER %03d  STAMINA %03d\nTEMP %.1f C  FATIGUE %03d  RATIONS %d/%d  SCRAP %03d  WAVE %02d" % [int(player.get("health")), int(state.get("hunger", 100)), int(state.get("thirst", 100)), int(state.get("stamina", 100)), float(state.get("body_temperature", 37.0)), int(state.get("fatigue", 0)), int(state.get("food_rations", 0)), int(state.get("water_rations", 0)), int(player.get("scrap")), wave]
    var weapon_label := hud.get_node_or_null("PanelContainer/VBoxContainer/WeaponStats")
    if weapon_label:
        var weapon: Dictionary = player.get_weapon_state()
        weapon_label.text = "WEAPON %s  |  %02d / %02d%s" % [String(weapon.get("name", "NONE")).to_upper(), int(weapon.get("ammo_in_magazine", 0)), int(weapon.get("reserve_ammo", 0)), "  |  RELOADING" if bool(weapon.get("reloading", false)) else ""]
    var traversal_label := hud.get_node_or_null("PanelContainer/VBoxContainer/TraversalStatus")
    if traversal_label:
        var traversal_state: Dictionary = player.get_traversal_state()
        var mode := String(traversal_state.get("mode", "ground")).to_upper()
        var status := "TRAVERSAL " + mode
        if mode == "SWIM" or mode == "DIVE":
            status += "  |  O2 %02d%%" % int(round(float(traversal_state.get("oxygen", 0.0)) / maxf(1.0, float(traversal_state.get("max_oxygen", 25.0))) * 100.0))
        elif mode == "PARACHUTE":
            status = "PARACHUTE OPEN"
        if is_instance_valid(player.active_vehicle) and player.active_vehicle.has_method("get_vehicle_state"):
            var vehicle_state: Dictionary = player.active_vehicle.get_vehicle_state()
            status = "DRIVING  %03d KM/H  |  G EXIT" % int(round(float(vehicle_state.get("speed_kph", 0.0))))
        traversal_label.text = status

func _on_hero_selected(index: int) -> void:
    if is_instance_valid(player):
        player.select_character(index - 1)
