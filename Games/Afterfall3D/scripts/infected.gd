extends CharacterBody3D
class_name AfterfallInfected

signal defeated(position: Vector3)

@export var move_speed := 2.45
@export var max_health := 70
@export var attack_damage := 9
@export var attack_interval := 1.1

var health := 70
var attack_timer := 0.0
var target: Node3D
var dead := false

func _ready() -> void:
    health = max_health
    add_to_group("infected")
    _build_body()

func _physics_process(delta: float) -> void:
    if dead or not is_instance_valid(target):
        return
    attack_timer = maxf(0.0, attack_timer - delta)
    var offset: Vector3 = target.global_position - global_position
    var flat := Vector3(offset.x, 0.0, offset.z)
    var distance := flat.length()
    if distance > 1.25:
        var direction := _steer_around_obstacles(flat.normalized())
        velocity.x = direction.x * move_speed
        velocity.z = direction.z * move_speed
        rotation.y = atan2(-direction.x, -direction.z)
    else:
        velocity.x = move_toward(velocity.x, 0.0, move_speed * delta * 3.0)
        velocity.z = move_toward(velocity.z, 0.0, move_speed * delta * 3.0)
        if attack_timer <= 0.0 and target.has_method("take_damage"):
            target.take_damage(attack_damage)
            attack_timer = attack_interval
    velocity.y = 0.0
    move_and_slide()

func _steer_around_obstacles(direction: Vector3) -> Vector3:
    var space := get_world_3d().direct_space_state
    var origin := global_position + Vector3(0, 0.7, 0)
    var exclude_list: Array[RID] = [get_rid()]
    if is_instance_valid(target) and target is CollisionObject3D:
        exclude_list.append((target as CollisionObject3D).get_rid())
    var forward_query := PhysicsRayQueryParameters3D.create(origin, origin + direction * 1.8)
    forward_query.exclude = exclude_list
    if space.intersect_ray(forward_query).is_empty():
        return direction
    var side := Vector3(-direction.z, 0.0, direction.x)
    var left_query := PhysicsRayQueryParameters3D.create(origin, origin + (direction + side * 0.9).normalized() * 2.2)
    left_query.exclude = exclude_list
    var right_query := PhysicsRayQueryParameters3D.create(origin, origin + (direction - side * 0.9).normalized() * 2.2)
    right_query.exclude = exclude_list
    var left_clear := space.intersect_ray(left_query).is_empty()
    var right_clear := space.intersect_ray(right_query).is_empty()
    if left_clear and not right_clear:
        return (direction + side * 0.9).normalized()
    if right_clear and not left_clear:
        return (direction - side * 0.9).normalized()
    return (direction + side * (1.0 if int(get_instance_id()) % 2 == 0 else -1.0) * 0.55).normalized()
func take_damage(amount: int) -> void:
    if dead:
        return
    health -= amount
    if health <= 0:
        dead = true
        defeated.emit(global_position)
        queue_free()

func _build_body() -> void:
    var capsule := CapsuleMesh.new()
    capsule.radius = 0.43
    capsule.height = 1.55
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.36, 0.46, 0.27)
    material.roughness = 0.92
    var mesh := MeshInstance3D.new()
    mesh.mesh = capsule
    mesh.material_override = material
    mesh.position.y = 0.8
    add_child(mesh)
    var head := MeshInstance3D.new()
    var head_mesh := SphereMesh.new()
    head_mesh.radius = 0.28
    head_mesh.height = 0.56
    head.mesh = head_mesh
    head.material_override = material
    head.position = Vector3(0, 1.62, 0)
    add_child(head)
    var shape := CollisionShape3D.new()
    var capsule_shape := CapsuleShape3D.new()
    capsule_shape.radius = 0.43
    capsule_shape.height = 1.55
    shape.shape = capsule_shape
    shape.position.y = 0.8
    add_child(shape)
