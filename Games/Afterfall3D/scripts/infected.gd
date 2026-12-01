extends CharacterBody3D
class_name AfterfallInfected

signal defeated(position: Vector3)

@export var move_speed := 2.45
@export var max_health := 70
@export var attack_damage := 9
@export var attack_interval := 1.1
@export var attack_range := 1.55
@export var attack_windup := 0.32

var health := 70
var attack_timer := 0.0
var windup_timer := 0.0
var target: Node3D
var dead := false
var knockback := Vector3.ZERO
var body_material: StandardMaterial3D
var body_mesh: MeshInstance3D
var attack_flash: OmniLight3D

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

    if windup_timer > 0.0:
        windup_timer = maxf(0.0, windup_timer - delta)
        velocity.x = move_toward(velocity.x, 0.0, move_speed * delta * 5.0)
        velocity.z = move_toward(velocity.z, 0.0, move_speed * delta * 5.0)
        if windup_timer <= 0.0:
            _resolve_attack()
    elif distance > attack_range:
        var direction := _steer_around_obstacles(flat.normalized())
        velocity.x = direction.x * move_speed
        velocity.z = direction.z * move_speed
        rotation.y = atan2(-direction.x, -direction.z)
    else:
        velocity.x = move_toward(velocity.x, 0.0, move_speed * delta * 4.0)
        velocity.z = move_toward(velocity.z, 0.0, move_speed * delta * 4.0)
        if attack_timer <= 0.0:
            _begin_attack()

    velocity.x += knockback.x
    velocity.z += knockback.z
    knockback = knockback.move_toward(Vector3.ZERO, delta * 12.0)
    velocity.y = 0.0
    move_and_slide()

func _begin_attack() -> void:
    attack_timer = attack_interval
    windup_timer = attack_windup
    if body_material:
        body_material.albedo_color = Color(0.72, 0.24, 0.16)
    if attack_flash:
        attack_flash.light_energy = 1.6

func _resolve_attack() -> void:
    if not is_instance_valid(target) or not target.has_method("take_damage"):
        return
    var offset: Vector3 = target.global_position - global_position
    var distance := Vector2(offset.x, offset.z).length()
    if distance <= attack_range + 0.35:
        target.take_damage(attack_damage)
    if body_material:
        body_material.albedo_color = Color(0.36, 0.46, 0.27)
    if attack_flash:
        attack_flash.light_energy = 0.0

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
    var away := global_position - (target.global_position if is_instance_valid(target) else global_position)
    away.y = 0.0
    if away.length_squared() > 0.001:
        knockback += away.normalized() * 2.8
    if body_material:
        body_material.albedo_color = Color(0.95, 0.72, 0.58)
        var tween := create_tween()
        tween.tween_property(body_material, "albedo_color", Color(0.36, 0.46, 0.27), 0.16)
    if health <= 0:
        dead = true
        defeated.emit(global_position)
        queue_free()

func _build_body() -> void:
    var capsule := CapsuleMesh.new()
    capsule.radius = 0.43
    capsule.height = 1.55
    body_material = StandardMaterial3D.new()
    body_material.albedo_color = Color(0.36, 0.46, 0.27)
    body_material.roughness = 0.92
    body_mesh = MeshInstance3D.new()
    body_mesh.mesh = capsule
    body_mesh.material_override = body_material
    body_mesh.position.y = 0.8
    add_child(body_mesh)

    var head := MeshInstance3D.new()
    var head_mesh := SphereMesh.new()
    head_mesh.radius = 0.28
    head_mesh.height = 0.56
    head.mesh = head_mesh
    head.material_override = body_material
    head.position = Vector3(0, 1.62, 0)
    add_child(head)

    attack_flash = OmniLight3D.new()
    attack_flash.light_color = Color(1.0, 0.12, 0.06)
    attack_flash.light_energy = 0.0
    attack_flash.omni_range = 2.4
    attack_flash.position = Vector3(0, 1.0, 0)
    add_child(attack_flash)

    var shape := CollisionShape3D.new()
    var capsule_shape := CapsuleShape3D.new()
    capsule_shape.radius = 0.43
    capsule_shape.height = 1.55
    shape.shape = capsule_shape
    shape.position.y = 0.8
    add_child(shape)
