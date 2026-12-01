extends Control

var joystick_finger := -1
var attack_finger := -1
var joystick_origin := Vector2(112, 0)
var joystick_vector := Vector2.ZERO
var attack_center := Vector2.ZERO
var joystick_active := false

func _ready() -> void:
    set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    queue_redraw()

func _process(_delta: float) -> void:
    var size := get_viewport_rect().size
    joystick_origin = Vector2(112, size.y - 112)
    attack_center = Vector2(size.x - 112, size.y - 112)

func _input(event: InputEvent) -> void:
    if event is InputEventScreenTouch:
        if event.pressed:
            if event.position.distance_to(joystick_origin) < 100.0 and joystick_finger == -1:
                joystick_finger = event.index
                joystick_active = true
                _update_joystick(event.position)
            elif event.position.distance_to(attack_center) < 82.0 and attack_finger == -1:
                attack_finger = event.index
                Input.action_press("attack")
        else:
            if event.index == joystick_finger:
                joystick_finger = -1
                joystick_active = false
                joystick_vector = Vector2.ZERO
                _apply_movement_actions()
            if event.index == attack_finger:
                attack_finger = -1
                Input.action_release("attack")
        queue_redraw()
    elif event is InputEventScreenDrag:
        if event.index == joystick_finger:
            _update_joystick(event.position)
            queue_redraw()

func _update_joystick(position: Vector2) -> void:
    joystick_vector = (position - joystick_origin).limit_length(68.0) / 68.0
    _apply_movement_actions()

func _apply_movement_actions() -> void:
    _set_action("move_left", joystick_vector.x < -0.22)
    _set_action("move_right", joystick_vector.x > 0.22)
    _set_action("move_forward", joystick_vector.y < -0.22)
    _set_action("move_back", joystick_vector.y > 0.22)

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
    draw_circle(attack_center, 58.0, Color(0.62, 0.19, 0.13, 0.42))
    draw_arc(attack_center, 58.0, 0.0, TAU, 48, Color(1.0, 0.68, 0.52, 0.8), 3.0)
    draw_string(ThemeDB.fallback_font, attack_center + Vector2(-23, 7), "HIT", HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color(1.0, 0.9, 0.82))
