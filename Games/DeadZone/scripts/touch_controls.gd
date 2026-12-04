extends Control

var joystick_finger := -1
var joystick_origin := Vector2.ZERO
var joystick_vector := Vector2.ZERO
var joystick_active := false
var aim_finger := -1
var aim_origin := Vector2.ZERO
var aim_vector := Vector2.ZERO
var aim_active := false
var attack_center := Vector2.ZERO
var fire_center := Vector2.ZERO
var reload_center := Vector2.ZERO
var weapon_center := Vector2.ZERO
var sprint_center := Vector2.ZERO
var food_center := Vector2.ZERO
var water_center := Vector2.ZERO
var traversal_center := Vector2.ZERO
var parachute_center := Vector2.ZERO
var descend_center := Vector2.ZERO
var vehicle_center := Vector2.ZERO
var action_fingers: Dictionary = {}
var layout_scale := 1.0
var joystick_radius := 70.0
var aim_radius := 62.0
var action_radii: Dictionary = {}

func _ready() -> void:
    set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    _update_layout()
    get_viewport().size_changed.connect(_on_viewport_size_changed)
    queue_redraw()

func _process(_delta: float) -> void:
    # Layout changes only on viewport resize; do not recalculate every frame.
    pass

func _exit_tree() -> void:
    # Prevent virtual inputs from remaining held if the HUD/control is removed mid-touch.
    var actions_to_release: Dictionary = {}
    for action in action_fingers.values():
        actions_to_release[action] = true
    for action in [&"move_left", &"move_right", &"move_forward", &"move_back", &"aim_left", &"aim_right", &"aim_up", &"aim_down"]:
        actions_to_release[action] = true
    for action in actions_to_release:
        Input.action_release(action)
    action_fingers.clear()
    joystick_finger = -1
    aim_finger = -1
    joystick_active = false
    aim_active = false
    joystick_vector = Vector2.ZERO
    aim_vector = Vector2.ZERO
func _on_viewport_size_changed() -> void:
    _update_layout()
    queue_redraw()

static func layout_for_size(size: Vector2) -> Dictionary:
    var scale := clampf(minf(size.x / 1280.0, size.y / 720.0), 0.42, 1.0)
    return {
        "scale": scale,
        "joystick_radius": 70.0 * scale,
        "aim_radius": 62.0 * scale,
        "joystick_origin": Vector2(size.x * 0.12, size.y * 0.78),
        "aim_origin": Vector2(size.x * 0.74, size.y * 0.78),
        "attack_center": Vector2(size.x * 0.92, size.y * 0.76),
        "fire_center": Vector2(size.x * 0.92, size.y * 0.53),
        "sprint_center": Vector2(size.x * 0.77, size.y * 0.53),
        "reload_center": Vector2(size.x * 0.62, size.y * 0.53),
        "weapon_center": Vector2(size.x * 0.62, size.y * 0.34),
        "food_center": Vector2(size.x * 0.77, size.y * 0.34),
        "water_center": Vector2(size.x * 0.92, size.y * 0.34),
        "traversal_center": Vector2(size.x * 0.40, size.y * 0.78),
        "parachute_center": Vector2(size.x * 0.40, size.y * 0.58),
        "descend_center": Vector2(size.x * 0.40, size.y * 0.38),
        "vehicle_center": Vector2(size.x * 0.50, size.y * 0.53),
        "action_radii": {
            &"vehicle_interact": 42.0 * scale,
            &"attack": 58.0 * scale,
            &"fire_weapon": 48.0 * scale,
            &"sprint": 44.0 * scale,
            &"reload_weapon": 42.0 * scale,
            &"weapon_next": 42.0 * scale,
            &"use_food": 40.0 * scale,
            &"use_water": 40.0 * scale,
            &"traversal_action": 36.0 * scale,
            &"deploy_parachute": 32.0 * scale,
            &"traversal_descend": 30.0 * scale
        }
    }

func _update_layout() -> void:
    var size := get_viewport_rect().size
    if size.x <= 0.0 or size.y <= 0.0:
        return
    var layout := layout_for_size(size)
    layout_scale = float(layout.scale)
    joystick_radius = float(layout.joystick_radius)
    aim_radius = float(layout.aim_radius)
    joystick_origin = layout.joystick_origin
    aim_origin = layout.aim_origin
    attack_center = layout.attack_center
    fire_center = layout.fire_center
    sprint_center = layout.sprint_center
    reload_center = layout.reload_center
    weapon_center = layout.weapon_center
    food_center = layout.food_center
    water_center = layout.water_center
    traversal_center = layout.traversal_center
    parachute_center = layout.parachute_center
    descend_center = layout.descend_center
    vehicle_center = layout.vehicle_center
    action_radii = layout.action_radii
func _input(event: InputEvent) -> void:
    if event is InputEventScreenTouch:
        if event.pressed:
            if event.position.distance_to(joystick_origin) < joystick_radius * 1.42 and joystick_finger == -1:
                joystick_finger = event.index
                joystick_active = true
                _update_joystick(event.position)
            else:
                var action := _action_at(event.position)
                if not action.is_empty():
                    action_fingers[event.index] = action
                    Input.action_press(action)
                elif event.position.distance_to(aim_origin) < aim_radius * 1.52 and aim_finger == -1:
                    aim_finger = event.index
                    aim_active = true
                    _update_aim(event.position)
        else:
            if event.index == joystick_finger:
                joystick_finger = -1
                joystick_active = false
                joystick_vector = Vector2.ZERO
                _apply_movement_actions()
            if event.index == aim_finger:
                aim_finger = -1
                aim_active = false
                aim_vector = Vector2.ZERO
                _apply_aim_actions()
            if action_fingers.has(event.index):
                var action: StringName = action_fingers[event.index]
                action_fingers.erase(event.index)
                _release_action_if_unused(action)
        queue_redraw()
    elif event is InputEventScreenDrag:
        if event.index == joystick_finger:
            _update_joystick(event.position)
            queue_redraw()
        elif event.index == aim_finger:
            _update_aim(event.position)
            queue_redraw()

func _release_action_if_unused(action: StringName) -> void:
    for held_action in action_fingers.values():
        if held_action == action:
            return
    Input.action_release(action)

func _action_at(position: Vector2) -> StringName:
    if position.distance_to(vehicle_center) <= float(action_radii.get(&"vehicle_interact", 42.0 * layout_scale)):
        return &"vehicle_interact"
    if position.distance_to(attack_center) <= float(action_radii.get(&"attack", 58.0 * layout_scale)):
        return &"attack"
    if position.distance_to(fire_center) <= float(action_radii.get(&"fire_weapon", 48.0 * layout_scale)):
        return &"fire_weapon"
    if position.distance_to(sprint_center) <= float(action_radii.get(&"sprint", 44.0 * layout_scale)):
        return &"sprint"
    if position.distance_to(reload_center) <= float(action_radii.get(&"reload_weapon", 42.0 * layout_scale)):
        return &"reload_weapon"
    if position.distance_to(weapon_center) <= float(action_radii.get(&"weapon_next", 42.0 * layout_scale)):
        return &"weapon_next"
    if position.distance_to(food_center) <= float(action_radii.get(&"use_food", 40.0 * layout_scale)):
        return &"use_food"
    if position.distance_to(water_center) <= float(action_radii.get(&"use_water", 40.0 * layout_scale)):
        return &"use_water"
    if position.distance_to(traversal_center) <= float(action_radii.get(&"traversal_action", 36.0 * layout_scale)):
        return &"traversal_action"
    if position.distance_to(parachute_center) <= float(action_radii.get(&"deploy_parachute", 32.0 * layout_scale)):
        return &"deploy_parachute"
    if position.distance_to(descend_center) <= float(action_radii.get(&"traversal_descend", 30.0 * layout_scale)):
        return &"traversal_descend"
    return &""
func _update_joystick(position: Vector2) -> void:
    joystick_vector = (position - joystick_origin).limit_length(joystick_radius * 0.97) / (joystick_radius * 0.97)
    _apply_movement_actions()

func _update_aim(position: Vector2) -> void:
    aim_vector = (position - aim_origin).limit_length(aim_radius) / aim_radius
    _apply_aim_actions()

func _apply_aim_actions() -> void:
    _set_action(&"aim_left", aim_vector.x < -0.18)
    _set_action(&"aim_right", aim_vector.x > 0.18)
    _set_action(&"aim_up", aim_vector.y < -0.18)
    _set_action(&"aim_down", aim_vector.y > 0.18)

func _apply_movement_actions() -> void:
    _set_action(&"move_left", joystick_vector.x < -0.22)
    _set_action(&"move_right", joystick_vector.x > 0.22)
    _set_action(&"move_forward", joystick_vector.y < -0.22)
    _set_action(&"move_back", joystick_vector.y > 0.22)

func _set_action(action: StringName, active: bool) -> void:
    if active and not Input.is_action_pressed(action):
        Input.action_press(action)
    elif not active and Input.is_action_pressed(action):
        Input.action_release(action)

func _draw() -> void:
    if not DisplayServer.is_touchscreen_available():
        return
    var base_color := Color(0.82, 0.9, 0.86, 0.18)
    var line_color := Color(0.82, 0.9, 0.86, 0.48)
    draw_circle(joystick_origin, joystick_radius, base_color)
    draw_arc(joystick_origin, joystick_radius, 0.0, TAU, 48, line_color, 2.0 * layout_scale)
    draw_circle(joystick_origin + joystick_vector * joystick_radius * 0.60, joystick_radius * 0.40, Color(0.65, 0.82, 0.74, 0.58))
    draw_circle(aim_origin, aim_radius, Color(0.25, 0.48, 0.62, 0.16))
    draw_arc(aim_origin, aim_radius, 0.0, TAU, 48, Color(0.55, 0.78, 0.9, 0.52), 2.0 * layout_scale)
    draw_circle(aim_origin + aim_vector * aim_radius * 0.61, aim_radius * 0.40, Color(0.42, 0.72, 0.9, 0.62))
    var font_size := int(round(13.0 * layout_scale))
    draw_string(ThemeDB.fallback_font, aim_origin + Vector2(-20, 5) * layout_scale, "AIM", HORIZONTAL_ALIGNMENT_LEFT, 44.0 * layout_scale, font_size, Color(1.0, 0.95, 0.86))
    _draw_button(attack_center, 58.0 * layout_scale, "HIT", Color(0.62, 0.19, 0.13, 0.48))
    _draw_button(fire_center, 48.0 * layout_scale, "FIRE", Color(0.62, 0.19, 0.13, 0.52))
    _draw_button(sprint_center, 44.0 * layout_scale, "RUN", Color(0.18, 0.38, 0.3, 0.50))
    _draw_button(reload_center, 42.0 * layout_scale, "RELOAD", Color(0.3, 0.34, 0.38, 0.50))
    _draw_button(weapon_center, 42.0 * layout_scale, "SWAP", Color(0.36, 0.3, 0.48, 0.50))
    _draw_button(food_center, 40.0 * layout_scale, "FOOD", Color(0.48, 0.38, 0.16, 0.50))
    _draw_button(water_center, 40.0 * layout_scale, "WATER", Color(0.16, 0.34, 0.48, 0.50))
    _draw_button(traversal_center, 36.0 * layout_scale, "CLIMB", Color(0.28, 0.42, 0.36, 0.58))
    _draw_button(parachute_center, 32.0 * layout_scale, "JUMP", Color(0.32, 0.42, 0.58, 0.58))
    _draw_button(descend_center, 30.0 * layout_scale, "DOWN", Color(0.38, 0.32, 0.25, 0.58))
    _draw_button(vehicle_center, 38.0 * layout_scale, "DRIVE", Color(0.48, 0.38, 0.16, 0.60))

func _draw_button(center: Vector2, radius: float, label: String, fill: Color) -> void:
    draw_circle(center, radius, fill)
    draw_arc(center, radius, 0.0, TAU, 40, Color(0.9, 0.92, 0.86, 0.78), 2.0 * layout_scale)
    var font_size := int(round(clampf(14.0 * layout_scale, 8.0, 14.0)))
    var label_width := radius * 1.65
    draw_string(ThemeDB.fallback_font, center + Vector2(-label_width * 0.5, font_size * 0.35), label, HORIZONTAL_ALIGNMENT_CENTER, label_width, font_size, Color(1.0, 0.95, 0.86))
