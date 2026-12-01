extends Control

var joystick_finger := -1
var joystick_origin := Vector2(112, 0)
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

func _ready() -> void:
    set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    _update_layout()
    queue_redraw()

func _process(_delta: float) -> void:
    _update_layout()

func _update_layout() -> void:
    var size := get_viewport_rect().size
    joystick_origin = Vector2(112, size.y - 112)
    aim_origin = Vector2(size.x - 118, 112)
    attack_center = Vector2(size.x - 100, size.y - 112)
    fire_center = Vector2(size.x - 100, size.y - 245)
    sprint_center = Vector2(size.x - 225, size.y - 245)
    reload_center = Vector2(size.x - 350, size.y - 245)
    weapon_center = Vector2(size.x - 350, size.y - 160)
    food_center = Vector2(size.x - 225, size.y - 112)
    water_center = Vector2(size.x - 350, size.y - 45)
    traversal_center = Vector2(size.x * 0.44, size.y - 110)
    parachute_center = Vector2(size.x * 0.44, size.y - 200)
    descend_center = Vector2(size.x * 0.44, size.y - 35)
    vehicle_center = Vector2(size.x * 0.57, size.y * 0.5)

func _input(event: InputEvent) -> void:
    if event is InputEventScreenTouch:
        if event.pressed:
            if event.position.distance_to(joystick_origin) < 100.0 and joystick_finger == -1:
                joystick_finger = event.index
                joystick_active = true
                _update_joystick(event.position)
            else:
                var action := _action_at(event.position)
                if not action.is_empty():
                    action_fingers[event.index] = action
                    Input.action_press(action)
                elif event.position.distance_to(aim_origin) < 94.0 and aim_finger == -1:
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
                Input.action_release(action)
        queue_redraw()
    elif event is InputEventScreenDrag:
        if event.index == joystick_finger:
            _update_joystick(event.position)
            queue_redraw()
        elif event.index == aim_finger:
            _update_aim(event.position)
            queue_redraw()

func _action_at(position: Vector2) -> StringName:
    if position.distance_to(vehicle_center) < 42.0:
        return &"vehicle_interact"
    if position.distance_to(attack_center) < 68.0:
        return &"attack"
    if position.distance_to(fire_center) < 58.0:
        return &"fire_weapon"
    if position.distance_to(sprint_center) < 52.0:
        return &"sprint"
    if position.distance_to(reload_center) < 48.0:
        return &"reload_weapon"
    if position.distance_to(weapon_center) < 48.0:
        return &"weapon_next"
    if position.distance_to(food_center) < 52.0:
        return &"use_food"
    if position.distance_to(water_center) < 52.0:
        return &"use_water"
    if position.distance_to(traversal_center) < 42.0:
        return &"traversal_action"
    if position.distance_to(parachute_center) < 38.0:
        return &"deploy_parachute"
    if position.distance_to(descend_center) < 34.0:
        return &"traversal_descend"
    return &""

func _update_joystick(position: Vector2) -> void:
    joystick_vector = (position - joystick_origin).limit_length(68.0) / 68.0
    _apply_movement_actions()

func _update_aim(position: Vector2) -> void:
    aim_vector = (position - aim_origin).limit_length(62.0) / 62.0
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
    draw_circle(joystick_origin, 70.0, base_color)
    draw_arc(joystick_origin, 70.0, 0.0, TAU, 48, line_color, 2.0)
    draw_circle(joystick_origin + joystick_vector * 42.0, 28.0, Color(0.65, 0.82, 0.74, 0.58))
    draw_circle(aim_origin, 62.0, Color(0.25, 0.48, 0.62, 0.16))
    draw_arc(aim_origin, 62.0, 0.0, TAU, 48, Color(0.55, 0.78, 0.9, 0.52), 2.0)
    draw_circle(aim_origin + aim_vector * 38.0, 25.0, Color(0.42, 0.72, 0.9, 0.62))
    draw_string(ThemeDB.fallback_font, aim_origin + Vector2(-20, 5), "AIM", HORIZONTAL_ALIGNMENT_LEFT, 44, 13, Color(1.0, 0.95, 0.86))
    _draw_button(attack_center, 58.0, "HIT", Color(0.62, 0.19, 0.13, 0.42))
    _draw_button(fire_center, 48.0, "FIRE", Color(0.62, 0.19, 0.13, 0.48))
    _draw_button(sprint_center, 44.0, "RUN", Color(0.18, 0.38, 0.3, 0.48))
    _draw_button(reload_center, 42.0, "RELOAD", Color(0.3, 0.34, 0.38, 0.48))
    _draw_button(weapon_center, 42.0, "SWAP", Color(0.36, 0.3, 0.48, 0.48))
    _draw_button(food_center, 40.0, "FOOD", Color(0.48, 0.38, 0.16, 0.48))
    _draw_button(water_center, 40.0, "WATER", Color(0.16, 0.34, 0.48, 0.48))
    _draw_button(traversal_center, 36.0, "CLIMB", Color(0.28, 0.42, 0.36, 0.55))
    _draw_button(parachute_center, 32.0, "JUMP", Color(0.32, 0.42, 0.58, 0.55))
    _draw_button(descend_center, 30.0, "DOWN", Color(0.38, 0.32, 0.25, 0.55))
    _draw_button(vehicle_center, 38.0, "DRIVE", Color(0.48, 0.38, 0.16, 0.58))

func _draw_button(center: Vector2, radius: float, label: String, fill: Color) -> void:
    draw_circle(center, radius, fill)
    draw_arc(center, radius, 0.0, TAU, 40, Color(0.9, 0.92, 0.86, 0.72), 2.0)
    draw_string(ThemeDB.fallback_font, center + Vector2(-radius * 0.55, 7), label, HORIZONTAL_ALIGNMENT_LEFT, radius * 1.1, 14, Color(1.0, 0.95, 0.86))
