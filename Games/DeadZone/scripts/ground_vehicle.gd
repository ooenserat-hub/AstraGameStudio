extends CharacterBody3D
class_name AfterfallGroundVehicle

signal driver_changed(driver: Node3D)
signal speed_changed(speed_mps: float)

@export var max_speed_mps := 18.0
@export var reverse_speed_mps := 5.0
@export var acceleration_mps2 := 7.5
@export var braking_mps2 := 13.0
@export var steering_rate := 1.65
@export var vehicle_mass_kg := 1250.0

var driver: Node3D
var current_speed_mps := 0.0
var _last_reported_speed := -1.0

func _ready() -> void:
    add_to_group("ground_vehicles")
    collision_layer = 1
    collision_mask = 1
    _build_vehicle_body()

func _physics_process(delta: float) -> void:
    if not is_instance_valid(driver):
        driver = null
        current_speed_mps = move_toward(current_speed_mps, 0.0, braking_mps2 * delta)
        return

    if Input.is_action_just_pressed("vehicle_interact"):
        exit_driver()
        return

    var throttle := Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
    var steering := Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
    var target_speed := max_speed_mps if throttle >= 0.0 else -reverse_speed_mps
    var rate := acceleration_mps2 if absf(throttle) > 0.01 else braking_mps2
    current_speed_mps = move_toward(current_speed_mps, target_speed * absf(throttle), rate * delta)

    var speed_ratio := clampf(absf(current_speed_mps) / max_speed_mps, 0.0, 1.0)
    if absf(current_speed_mps) > 0.15:
        rotation.y -= steering * steering_rate * speed_ratio * signf(current_speed_mps) * delta

    var forward := -global_basis.z
    velocity.x = forward.x * current_speed_mps
    velocity.z = forward.z * current_speed_mps
    if not is_on_floor():
        velocity.y -= 22.0 * delta
    else:
        velocity.y = 0.0
    move_and_slide()

    if is_instance_valid(driver):
        driver.global_position = global_position + global_basis * Vector3(0.0, 1.05, 0.25)
        driver.global_rotation.y = global_rotation.y
    if absf(current_speed_mps - _last_reported_speed) >= 0.25:
        _last_reported_speed = current_speed_mps
        speed_changed.emit(current_speed_mps)

func enter_driver(candidate: Node3D) -> bool:
    if is_instance_valid(driver) or not is_instance_valid(candidate):
        return false
    if not candidate.has_method("enter_vehicle") or not candidate.enter_vehicle(self):
        return false
    driver = candidate
    driver_changed.emit(driver)
    return true

func exit_driver() -> void:
    if not is_instance_valid(driver):
        driver = null
        return
    var exiting_driver := driver
    driver = null
    current_speed_mps = 0.0
    var side := global_basis.x * 2.1
    var exit_position := global_position + side + Vector3.UP * 0.25
    if exiting_driver.has_method("exit_vehicle"):
        exiting_driver.exit_vehicle(exit_position)
    driver_changed.emit(null)

func get_vehicle_state() -> Dictionary:
    return {
        "occupied": is_instance_valid(driver),
        "speed_mps": current_speed_mps,
        "speed_kph": current_speed_mps * 3.6,
        "mass_kg": vehicle_mass_kg
    }

func _build_vehicle_body() -> void:
    var chassis := BoxMesh.new()
    chassis.size = Vector3(2.0, 0.72, 3.8)
    _add_visual(chassis, Vector3(0.0, 0.78, 0.0), Color(0.19, 0.25, 0.22))
    var cabin := BoxMesh.new()
    cabin.size = Vector3(1.65, 0.9, 1.8)
    _add_visual(cabin, Vector3(0.0, 1.55, 0.25), Color(0.12, 0.2, 0.22))
    var bumper := BoxMesh.new()
    bumper.size = Vector3(2.05, 0.22, 0.22)
    _add_visual(bumper, Vector3(0.0, 0.48, -1.95), Color(0.34, 0.36, 0.33))
    for x in [-0.94, 0.94]:
        for z in [-1.25, 1.25]:
            var wheel := CylinderMesh.new()
            wheel.top_radius = 0.43
            wheel.bottom_radius = 0.43
            wheel.height = 0.28
            wheel.radial_segments = 12
            var wheel_node := _add_visual(wheel, Vector3(x, 0.48, z), Color(0.055, 0.06, 0.06))
            wheel_node.rotation.z = PI * 0.5

    var collision := CollisionShape3D.new()
    collision.name = "VehicleCollision"
    var box := BoxShape3D.new()
    box.size = Vector3(2.0, 1.35, 3.8)
    collision.shape = box
    collision.position.y = 0.78
    add_child(collision)

func _add_visual(mesh: Mesh, at: Vector3, color: Color) -> MeshInstance3D:
    var instance := MeshInstance3D.new()
    instance.mesh = mesh
    instance.position = at
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.roughness = 0.82
    instance.material_override = material
    add_child(instance)
    return instance
