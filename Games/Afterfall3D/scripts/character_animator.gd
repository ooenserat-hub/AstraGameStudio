extends Node

var torso: Node3D
var head_pivot: Node3D
var arm_left: Node3D
var arm_right: Node3D
var leg_left: Node3D
var leg_right: Node3D
var infected := false
var phase := 0.0
var action_time := 0.0
var action_name := "idle"
var move_amount := 0.0

func _process(delta: float) -> void:
    phase += delta * (5.2 if infected else 7.0)
    if action_time > 0.0:
        action_time = maxf(0.0, action_time - delta)
    if not is_instance_valid(torso):
        return
    var gait := sin(phase) * move_amount
    var idle := sin(phase * 0.48) * 0.025
    torso.position.y = (1.05 if not infected else 1.05) + absf(gait) * 0.035 + idle
    torso.rotation.z = sin(phase * 0.5) * 0.025
    if is_instance_valid(head_pivot):
        head_pivot.rotation.x = sin(phase * 0.7) * 0.035
    if is_instance_valid(arm_left):
        arm_left.rotation.x = gait * 0.55
    if is_instance_valid(arm_right):
        arm_right.rotation.x = -gait * 0.55
    if is_instance_valid(leg_left):
        leg_left.rotation.x = -gait * 0.72
    if is_instance_valid(leg_right):
        leg_right.rotation.x = gait * 0.72
    if action_time > 0.0 and action_name == "attack":
        if is_instance_valid(arm_right):
            arm_right.rotation.x = -1.15 * (action_time / 0.28)
    elif action_time > 0.0 and action_name == "fire":
        if is_instance_valid(arm_right):
            arm_right.rotation.x = -0.42 - 0.18 * (action_time / 0.12)
    elif action_time > 0.0 and action_name == "reload":
        if is_instance_valid(arm_right):
            arm_right.rotation.x = -0.72
        if is_instance_valid(arm_left):
            arm_left.rotation.x = -0.48
    elif action_time > 0.0 and action_name == "hurt":
        torso.rotation.z = 0.28 * (action_time / 0.22)
    elif action_time > 0.0 and action_name == "death":
        torso.rotation.z = 1.25 * (1.0 - action_time / 0.8)

func set_moving(value: bool) -> void:
    move_amount = move_toward(move_amount, 1.0 if value else 0.0, 6.0 * get_process_delta_time())

func play_action(action: String) -> void:
    action_name = action
    match action:
        "attack":
            action_time = 0.28
        "fire":
            action_time = 0.12
        "reload":
            action_time = 0.65
        "hurt":
            action_time = 0.22
        "death":
            action_time = 0.8
        _:
            action_time = 0.0
