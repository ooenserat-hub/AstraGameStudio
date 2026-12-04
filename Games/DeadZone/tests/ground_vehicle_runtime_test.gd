extends SceneTree

const VEHICLE_SCRIPT = preload("res://scripts/ground_vehicle.gd")
const PLAYER_SCRIPT = preload("res://scripts/player.gd")
const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")

func _initialize() -> void:
    call_deferred("_run")

func _ensure_action(action: StringName) -> void:
    if not InputMap.has_action(action):
        InputMap.add_action(action)

func _run() -> void:
    var actions: Array[StringName] = [
        &"move_forward", &"move_back", &"move_left", &"move_right", &"sprint",
        &"vehicle_interact", &"traversal_dive", &"traversal_descend", &"traversal_action",
        &"jump", &"aim_right", &"aim_left", &"aim_down", &"aim_up", &"deploy_parachute",
        &"attack", &"fire_weapon", &"reload_weapon", &"weapon_next", &"weapon_previous",
        &"use_food", &"use_water"
    ]
    for action in actions:
        _ensure_action(action)

    var floor_body := StaticBody3D.new()
    var floor_collision := CollisionShape3D.new()
    var floor_shape := BoxShape3D.new()
    floor_shape.size = Vector3(80.0, 1.0, 80.0)
    floor_collision.shape = floor_shape
    floor_body.add_child(floor_collision)
    floor_body.position.y = -0.5
    root.add_child(floor_body)

    var player := CharacterBody3D.new()
    player.set_script(PLAYER_SCRIPT)
    player.configure_character(CHARACTER_FACTORY.hero(0))
    player.position = Vector3(0.0, 0.95, 0.0)
    root.add_child(player)

    var vehicle := CharacterBody3D.new()
    vehicle.set_script(VEHICLE_SCRIPT)
    vehicle.position = Vector3(0.0, 0.72, 0.0)
    root.add_child(vehicle)
    await physics_frame

    assert(vehicle.is_in_group("ground_vehicles"), "vehicle must register for proximity interaction")
    player._try_vehicle_interaction()
    assert(vehicle.driver == player, "nearby interaction must transfer driver ownership to the vehicle")
    assert(player.active_vehicle == vehicle, "player must enter the seated state")
    assert(not player.model_root.visible, "player character model must hide while seated")
    await physics_frame
    assert(player.body_collision.disabled, "player capsule must not collide independently while seated")

    Input.action_press("move_forward")
    for frame in range(30):
        await physics_frame
    Input.action_release("move_forward")
    assert(vehicle.current_speed_mps > 0.5, "throttle input must accelerate the vehicle")
    assert(vehicle.global_position.z < -0.2, "vehicle must move along its forward axis")
    var heading_before_steer := vehicle.rotation.y
    Input.action_press("move_forward")
    Input.action_press("move_right")
    for frame in range(25):
        await physics_frame
    Input.action_release("move_forward")
    Input.action_release("move_right")
    assert(absf(vehicle.rotation.y - heading_before_steer) > 0.05, "steering input must change the vehicle heading")
    assert(player.global_position.distance_to(vehicle.global_position) < 2.0, "driver must remain attached to the moving vehicle")

    player._try_vehicle_interaction()
    await physics_frame
    assert(vehicle.driver == null, "exit must release the driver")
    assert(player.active_vehicle == null, "player must leave the seated state")
    assert(player.model_root.visible, "player model must return after exiting")
    assert(not player.body_collision.disabled, "player collision must be restored after exiting")
    assert(vehicle.current_speed_mps == 0.0, "vehicle must stop when the driver exits")

    Input.action_release("move_forward")
    player.queue_free()
    vehicle.queue_free()
    floor_body.queue_free()
    await process_frame
    print("AFTERFALL_GROUND_VEHICLE_PASS entry=verified acceleration=verified_steering_axis=verified seat_follow=verified exit=verified")
    quit(0)
