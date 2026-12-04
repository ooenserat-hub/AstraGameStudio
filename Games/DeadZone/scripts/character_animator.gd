extends Node

signal action_finished(action: String)

const RIGGED_CONTROLLER_SCRIPT := preload("res://scripts/rigged_character_animator.gd")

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
var traversal_pose := "ground"
var rigged_controller: Node

func _process(delta: float) -> void:
    if is_instance_valid(rigged_controller):
        return
    phase += delta * (5.2 if infected else 7.0)
    if action_time > 0.0:
        action_time = maxf(0.0, action_time - delta)
        if action_time <= 0.0:
            action_finished.emit(action_name)
    if not is_instance_valid(torso):
        return
    var gait := sin(phase) * move_amount
    var idle := sin(phase * 0.48) * 0.025
    torso.position.y = 1.05 + absf(gait) * 0.035 + idle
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

    match traversal_pose:
        "climb":
            if is_instance_valid(arm_left):
                arm_left.rotation.x = -1.0 + sin(phase * 1.4) * 0.22
            if is_instance_valid(arm_right):
                arm_right.rotation.x = -1.0 - sin(phase * 1.4) * 0.22
            if is_instance_valid(leg_left):
                leg_left.rotation.x = 0.42
            if is_instance_valid(leg_right):
                leg_right.rotation.x = -0.42
        "rappel":
            if is_instance_valid(arm_left):
                arm_left.rotation.x = -0.78
            if is_instance_valid(arm_right):
                arm_right.rotation.x = -0.92
        "zipline":
            if is_instance_valid(arm_left):
                arm_left.rotation.z = -0.75
            if is_instance_valid(arm_right):
                arm_right.rotation.z = 0.75
        "parachute":
            if is_instance_valid(arm_left):
                arm_left.rotation.z = -1.0
            if is_instance_valid(arm_right):
                arm_right.rotation.z = 1.0
        "swim", "dive":
            if is_instance_valid(arm_left):
                arm_left.rotation.x = -0.6 + sin(phase) * 0.25
            if is_instance_valid(arm_right):
                arm_right.rotation.x = -0.6 - sin(phase) * 0.25
            if is_instance_valid(leg_left):
                leg_left.rotation.x = sin(phase * 1.3) * 0.38
            if is_instance_valid(leg_right):
                leg_right.rotation.x = -sin(phase * 1.3) * 0.38

func set_moving(value: bool) -> void:
    if is_instance_valid(rigged_controller):
        rigged_controller.set_moving(value)
        return
    move_amount = move_toward(move_amount, 1.0 if value else 0.0, 6.0 * get_process_delta_time())

func set_sprinting(value: bool) -> bool:
    if is_instance_valid(rigged_controller) and rigged_controller.has_method("set_sprinting"):
        return bool(rigged_controller.set_sprinting(value))
    return false

func set_traversal_pose(pose: String) -> void:
    if is_instance_valid(rigged_controller):
        rigged_controller.set_traversal_pose(pose)
        return
    traversal_pose = pose
    if pose == "ground":
        if is_instance_valid(arm_left):
            arm_left.rotation.z = 0.0
        if is_instance_valid(arm_right):
            arm_right.rotation.z = 0.0

func play_action(action: String) -> bool:
    if is_instance_valid(rigged_controller):
        return bool(rigged_controller.play_action(action))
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

    return action_time > 0.0

func configure_rigged(animation_player: AnimationPlayer, skeleton: Skeleton3D, use_infected_profile: bool = false) -> Dictionary:
    if is_instance_valid(rigged_controller):
        rigged_controller.queue_free()
    rigged_controller = RIGGED_CONTROLLER_SCRIPT.new()
    add_child(rigged_controller)
    rigged_controller.action_finished.connect(_on_rigged_action_finished)
    var result: Dictionary = rigged_controller.configure(animation_player, skeleton, use_infected_profile)
    if not result.get("success", false):
        rigged_controller.queue_free()
        rigged_controller = null
    return result

func configure_quaternius(animation_player: AnimationPlayer, skeleton: Skeleton3D, use_infected_profile: bool, library: AnimationLibrary, supplemental_library: AnimationLibrary) -> Dictionary:
    if is_instance_valid(rigged_controller):
        rigged_controller.queue_free()
    rigged_controller = RIGGED_CONTROLLER_SCRIPT.new()
    add_child(rigged_controller)
    rigged_controller.action_finished.connect(_on_rigged_action_finished)
    var result: Dictionary = rigged_controller.configure_with_library(animation_player, skeleton, use_infected_profile, library, supplemental_library)
    if not result.get("success", false):
        rigged_controller.queue_free()
        rigged_controller = null
    return result

func play_attack_variant(variant: String) -> bool:
    if is_instance_valid(rigged_controller) and rigged_controller.has_method("play_attack_variant"):
        return bool(rigged_controller.play_attack_variant(variant))
    return play_action("attack")

func play_hit_reaction(impact: float) -> bool:
    if is_instance_valid(rigged_controller) and rigged_controller.has_method("play_hit_reaction"):
        return bool(rigged_controller.play_hit_reaction(impact))
    return play_action("hurt")

func get_action_duration(action: String) -> float:
    if is_instance_valid(rigged_controller):
        return float(rigged_controller.get_action_duration(action))
    if action == "death":
        return 0.8
    if action == "attack":
        return 0.28
    if action == "reload":
        return 0.65
    if action == "fire":
        return 0.12
    if action == "hurt":
        return 0.22
    return 0.0

func _on_rigged_action_finished(action: String) -> void:
    action_finished.emit(action)
