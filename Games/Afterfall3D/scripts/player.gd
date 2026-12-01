extends CharacterBody3D
class_name AfterfallPlayer

signal health_changed(current: int, maximum: int)
signal scrap_changed(total: int)
signal player_died

@export var move_speed := 6.2
@export var max_health := 100
@export var attack_damage := 45
@export var attack_range := 2.25
@export var attack_cooldown := 0.42

var health := 100
var scrap := 0
var attack_timer := 0.0
var invulnerability_timer := 0.0
var facing := Vector3.FORWARD
var dead := false

func _ready() -> void:
    health = max_health
    add_to_group("player")
    _build_body()

func _physics_process(delta: float) -> void:
    if dead:
        return
    attack_timer = maxf(0.0, attack_timer - delta)
    invulnerability_timer = maxf(0.0, invulnerability_timer - delta)
    var input := Vector2(Input.get_action_strength("move_right") - Input.get_action_strength("move_left"), Input.get_action_strength("move_back") - Input.get_action_strength("move_forward"))
    if input.length_squared() > 1.0:
        input = input.normalized()
    var direction := Vector3(input.x, 0.0, input.y)
    velocity.x = direction.x * move_speed
    velocity.z = direction.z * move_speed
    velocity.y = 0.0
    if direction.length_squared() > 0.001:
        facing = direction.normalized()
        rotation.y = atan2(-facing.x, -facing.z)
    move_and_slide()
    if Input.is_action_just_pressed("attack"):
        attack()

func _build_body() -> void:
    var capsule := CapsuleMesh.new()
    capsule.radius = 0.42
    capsule.height = 1.65
    var material := _material(Color(0.22, 0.48, 0.42))
    material.metallic = 0.12
    material.roughness = 0.48
    var mesh := MeshInstance3D.new()
    mesh.mesh = capsule
    mesh.material_override = material
    mesh.position.y = 0.85
    add_child(mesh)
    var head := MeshInstance3D.new()
    var head_mesh := SphereMesh.new()
    head_mesh.radius = 0.27
    head_mesh.height = 0.54
    head.mesh = head_mesh
    head.material_override = _material(Color(0.72, 0.62, 0.48))
    head.position = Vector3(0, 1.72, 0)
    add_child(head)
    var shape := CollisionShape3D.new()
    var capsule_shape := CapsuleShape3D.new()
    capsule_shape.radius = 0.42
    capsule_shape.height = 1.65
    shape.shape = capsule_shape
    shape.position.y = 0.85
    add_child(shape)

func attack() -> void:
    if attack_timer > 0.0:
        return
    attack_timer = attack_cooldown
    var hit_count := 0
    for enemy in get_tree().get_nodes_in_group("infected"):
        if not is_instance_valid(enemy):
            continue
        var offset: Vector3 = enemy.global_position - global_position
        var distance := Vector2(offset.x, offset.z).length()
        if distance <= attack_range and offset.normalized().dot(facing) > 0.05:
            enemy.take_damage(attack_damage)
            hit_count += 1
    if hit_count > 0:
        _show_attack_feedback()

func take_damage(amount: int) -> void:
    if dead or invulnerability_timer > 0.0:
        return
    health = maxi(0, health - amount)
    invulnerability_timer = 0.65
    health_changed.emit(health, max_health)
    if health <= 0:
        dead = true
        player_died.emit()

func collect_scrap(amount: int) -> void:
    scrap += amount
    scrap_changed.emit(scrap)

func _show_attack_feedback() -> void:
    var flash := OmniLight3D.new()
    flash.light_color = Color(0.4, 0.85, 0.72)
    flash.light_energy = 1.8
    flash.omni_range = 3.0
    flash.position = Vector3(0, 1.0, -1.0)
    add_child(flash)
    var tween := create_tween()
    tween.tween_property(flash, "light_energy", 0.0, 0.12)
    tween.tween_callback(flash.queue_free)

func _material(color: Color) -> StandardMaterial3D:
    var value := StandardMaterial3D.new()
    value.albedo_color = color
    value.roughness = 0.72
    return value
