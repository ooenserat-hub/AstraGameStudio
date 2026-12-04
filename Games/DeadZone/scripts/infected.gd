extends CharacterBody3D
class_name DeadZoneInfected

signal defeated(position: Vector3)

@export var move_speed := 2.45
@export var max_health := 70
@export var attack_damage := 9
@export var attack_interval := 1.1
@export var attack_range := 1.55
@export var attack_windup := 0.32
@export_range(0.5, 5.0, 0.05) var death_cleanup_delay := 2.25

const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")
var character_id := "hollow_man"
var character_name := "The Hollow Man"
var health := 70
var attack_timer := 0.0
var windup_timer := 0.0
var target: Node3D
var dead := false
var ai_state := "idle"
var sight_range := 24.0
var sight_fov_degrees := 150.0
var memory_duration := 5.5
var investigate_duration := 4.0
var _lost_sight_timer := 0.0
var _investigate_timer := 0.0
var _last_known_target_position := Vector3.ZERO
var _search_phase := 0.0
var _hurt_reaction_cooldown := 0.0
var attack_variant := "scratch"
var _attack_damage_scale := 1.0
var _attack_range_bonus := 0.0
var pack_slot_radius := 2.25
var knockback := Vector3.ZERO
var dodge_timer := 0.0
var dodge_cooldown := 0.0
var dodge_direction := Vector3.ZERO
var body_material: StandardMaterial3D
var animator: Node
var _death_cleanup_tween: Tween
var _death_finalized := false
@export var hit_flash_enabled := true
var _hit_flash_material: StandardMaterial3D
var _hit_flash_tween: Tween

func configure_character(data: Dictionary) -> void:
    character_id = String(data.id)
    character_name = String(data.name)
    max_health = int(data.health)
    health = max_health
    move_speed = float(data.speed)
    attack_damage = int(data.damage)
    attack_interval = 1.1 if data.role != "Alpha" else 0.82
    attack_range = 1.55 if data.role != "Brute" else 1.9
    attack_windup = 0.32
    attack_variant = "scratch"
    _attack_damage_scale = 1.0
    _attack_range_bonus = 0.0
    match character_id:
        "the_abomination":
            attack_variant = "heavy_slam"
            attack_windup = 0.62
            attack_interval = 1.55
            _attack_damage_scale = 1.35
            _attack_range_bonus = 0.2
        "the_revenant":
            attack_variant = "pursuit_lunge"
            attack_windup = 0.24
            attack_interval = 0.92
            _attack_damage_scale = 1.12
            _attack_range_bonus = 0.15
        "grave_matriarch":
            attack_variant = "alpha_strike"
            attack_windup = 0.46
            attack_interval = 1.22
            _attack_damage_scale = 1.18
            _attack_range_bonus = 0.25
        "night_stalker":
            attack_variant = "ambush_swipe"
            attack_windup = 0.22
            attack_interval = 1.28
            _attack_damage_scale = 1.08

func _ready() -> void:
    health = max_health
    add_to_group("infected")
    _build_body()
    if is_instance_valid(target):
        var initial_direction := target.global_position - global_position
        initial_direction.y = 0.0
        if initial_direction.length_squared() > 0.001:
            rotation.y = atan2(-initial_direction.x, -initial_direction.z)

func _physics_process(delta: float) -> void:
    if dead:
        return
    attack_timer = maxf(0.0, attack_timer - delta)
    _hurt_reaction_cooldown = maxf(0.0, _hurt_reaction_cooldown - delta)
    _update_perception(delta)
    if ai_state == "idle":
        velocity.x = move_toward(velocity.x, 0.0, move_speed * delta * 4.0)
        velocity.z = move_toward(velocity.z, 0.0, move_speed * delta * 4.0)
    elif ai_state == "investigate":
        _move_toward_point(_last_known_target_position, move_speed * 0.82, delta)
        _investigate_timer = maxf(0.0, _investigate_timer - delta)
        if global_position.distance_to(_last_known_target_position) < 1.25 or _investigate_timer <= 0.0:
            ai_state = "search"
            _search_phase = 0.0
            _investigate_timer = investigate_duration
    elif ai_state == "search":
        _investigate_timer = maxf(0.0, _investigate_timer - delta)
        _search_phase += delta * 1.8
        var search_point := _last_known_target_position + Vector3(cos(_search_phase), 0.0, sin(_search_phase)) * 2.2
        _move_toward_point(search_point, move_speed * 0.55, delta)
        if _investigate_timer <= 0.0:
            ai_state = "idle"
    elif ai_state == "chase" or ai_state == "attack":
        if not is_instance_valid(target):
            ai_state = "idle"
            return
        var offset: Vector3 = target.global_position - global_position
        var flat := Vector3(offset.x, 0.0, offset.z)
        var distance := flat.length()
        dodge_cooldown = maxf(0.0, dodge_cooldown - delta)
        if character_id == "the_revenant" and dodge_timer <= 0.0 and dodge_cooldown <= 0.0 and distance > attack_range + 1.0 and distance < 12.0 and randf() < delta * 0.18:
            _begin_dodge(flat)
        if dodge_timer > 0.0:
            dodge_timer = maxf(0.0, dodge_timer - delta)
            velocity.x = dodge_direction.x * move_speed * 1.55
            velocity.z = dodge_direction.z * move_speed * 1.55
            if dodge_timer <= 0.0:
                dodge_direction = Vector3.ZERO
        elif windup_timer > 0.0:
            windup_timer = maxf(0.0, windup_timer - delta)
            velocity.x = move_toward(velocity.x, 0.0, move_speed * delta * 5.0)
            velocity.z = move_toward(velocity.z, 0.0, move_speed * delta * 5.0)
            if windup_timer <= 0.0:
                _resolve_attack()
        elif distance > attack_range:
            ai_state = "chase"
            var flank_position := _get_pack_flank_position()
            var flank_offset := flank_position - global_position
            flank_offset.y = 0.0
            var chase_vector := flank_offset if flank_offset.length() > 0.15 else flat
            var direction := _steer_around_obstacles(chase_vector.normalized())
            velocity.x = direction.x * move_speed
            velocity.z = direction.z * move_speed
            rotation.y = atan2(-direction.x, -direction.z)
        else:
            ai_state = "attack"
            velocity.x = move_toward(velocity.x, 0.0, move_speed * delta * 4.0)
            velocity.z = move_toward(velocity.z, 0.0, move_speed * delta * 4.0)
            if attack_timer <= 0.0:
                _begin_attack()
    if is_instance_valid(animator):
        var is_moving := Vector2(velocity.x, velocity.z).length() > 0.12
        animator.set_moving(is_moving)
        if animator.has_method("set_sprinting"):
            animator.set_sprinting(character_id == "the_revenant" and is_moving and ai_state == "chase" and windup_timer <= 0.0)
    velocity.x += knockback.x
    velocity.z += knockback.z
    knockback = knockback.move_toward(Vector3.ZERO, delta * 12.0)
    velocity.y = 0.0
    move_and_slide()

func _update_perception(delta: float) -> void:
    if not is_instance_valid(target):
        ai_state = "idle"
        return
    if _can_see_target():
        _last_known_target_position = target.global_position
        _lost_sight_timer = memory_duration
        ai_state = "attack" if Vector2(target.global_position.x - global_position.x, target.global_position.z - global_position.z).length() <= attack_range else "chase"
        return
    if ai_state == "chase" or ai_state == "attack":
        _lost_sight_timer = maxf(0.0, _lost_sight_timer - delta)
        if _lost_sight_timer <= 0.0:
            ai_state = "investigate"
            _investigate_timer = investigate_duration
            windup_timer = 0.0
    elif ai_state == "idle" and _last_known_target_position != Vector3.ZERO:
        ai_state = "investigate"
        _investigate_timer = investigate_duration

func _can_see_target() -> bool:
    if not is_instance_valid(target):
        return false
    var to_target := target.global_position + Vector3.UP * 0.9 - (global_position + Vector3.UP * 1.0)
    var distance := to_target.length()
    if distance > sight_range or distance < 0.01:
        return false
    var forward := -global_basis.z
    var angle := rad_to_deg(acos(clampf(forward.normalized().dot(to_target.normalized()), -1.0, 1.0)))
    if angle > sight_fov_degrees * 0.5:
        return false
    var query := PhysicsRayQueryParameters3D.create(global_position + Vector3.UP * 1.0, target.global_position + Vector3.UP * 0.9)
    query.exclude = [get_rid()]
    var hit := get_world_3d().direct_space_state.intersect_ray(query)
    return hit.is_empty() or hit.get("collider") == target

func _get_pack_flank_position() -> Vector3:
    if not is_instance_valid(target):
        return global_position
    var pack: Array[Node3D] = []
    for candidate in get_tree().get_nodes_in_group("infected"):
        if candidate == self or not candidate is Node3D or not is_instance_valid(candidate):
            continue
        if candidate.get("dead") == true or candidate.get("target") != target:
            continue
        if candidate.global_position.distance_to(target.global_position) <= 14.0:
            pack.append(candidate as Node3D)
    pack.append(self)
    pack.sort_custom(func(a: Node3D, b: Node3D) -> bool: return a.get_instance_id() < b.get_instance_id())
    var slot := pack.find(self)
    var count := maxi(1, pack.size())
    var radius := pack_slot_radius
    if character_id == "the_revenant":
        radius = 3.4
    elif character_id.to_lower().contains("brute"):
        radius = 1.55
    var angle := TAU * float(slot) / float(count) + float(count % 2) * 0.18
    return target.global_position + Vector3(cos(angle) * radius, 0.0, sin(angle) * radius)
func _move_toward_point(point: Vector3, speed: float, delta: float) -> void:
    var offset := point - global_position
    var flat := Vector3(offset.x, 0.0, offset.z)
    if flat.length() < 0.08:
        velocity.x = move_toward(velocity.x, 0.0, speed * delta * 4.0)
        velocity.z = move_toward(velocity.z, 0.0, speed * delta * 4.0)
        return
    var direction := _steer_around_obstacles(flat.normalized())
    velocity.x = direction.x * speed
    velocity.z = direction.z * speed
    rotation.y = atan2(-direction.x, -direction.z)

func hear_noise(noise_position: Vector3, radius: float) -> bool:
    if dead or global_position.distance_to(noise_position) > radius:
        return false
    if ai_state == "idle" or ai_state == "search" or ai_state == "investigate":
        _last_known_target_position = noise_position
        _investigate_timer = investigate_duration
        ai_state = "investigate"
        return true
    return false
func _begin_dodge(to_target: Vector3) -> bool:
    if character_id != "the_revenant" or dodge_timer > 0.0 or dodge_cooldown > 0.0 or not is_instance_valid(animator):
        return false
    var flat := Vector3(to_target.x, 0.0, to_target.z)
    if flat.length_squared() < 0.001 or not animator.play_action("dodge"):
        return false
    var side := Vector3(-flat.z, 0.0, flat.x).normalized()
    if int(get_instance_id()) % 2 == 0:
        side = -side
    dodge_direction = side
    var authored_duration := float(animator.get_action_duration("dodge"))
    dodge_timer = clampf(authored_duration, 0.45, 0.9)
    dodge_cooldown = 4.2
    windup_timer = 0.0
    return true

func _begin_attack() -> bool:
    if dead or windup_timer > 0.0 or attack_timer > 0.0 or not is_instance_valid(target):
        return false
    attack_timer = attack_interval
    windup_timer = attack_windup
    var to_target := target.global_position - global_position
    to_target.y = 0.0
    if to_target.length_squared() > 0.001:
        rotation.y = atan2(-to_target.normalized().x, -to_target.normalized().z)
    if is_instance_valid(animator):
        if animator.has_method("play_attack_variant"):
            animator.play_attack_variant(attack_variant)
        else:
            animator.play_action("attack")
    return true

func _resolve_attack() -> bool:
    if dead or not is_instance_valid(target) or not target.has_method("take_damage"):
        return false
    var offset: Vector3 = target.global_position - global_position
    var flat := Vector3(offset.x, 0.0, offset.z)
    var distance := flat.length()
    if distance > attack_range + _attack_range_bonus or distance < 0.01:
        return false
    var forward := -global_basis.z
    if forward.normalized().dot(flat.normalized()) < 0.2:
        return false
    if not _can_see_target():
        return false
    var final_damage := maxi(1, roundi(float(attack_damage) * _attack_damage_scale))
    target.take_damage(final_damage)
    return true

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
    if dead or amount <= 0 or (character_id == "the_revenant" and dodge_timer > 0.05):
        return
    health = maxi(0, health - amount)
    var away := global_position - (target.global_position if is_instance_valid(target) else global_position)
    away.y = 0.0
    if away.length_squared() > 0.001:
        var resistance := 0.42 if character_id == "the_abomination" else 1.0
        var impact_strength := clampf(float(amount) / 24.0, 0.55, 1.5) * 2.8 * resistance
        knockback += away.normalized() * impact_strength
        knockback = knockback.limit_length(5.2)
    if health <= 0:
        dead = true
        if is_instance_valid(animator):
            animator.play_action("death")
        _begin_death_lifecycle()
        defeated.emit(global_position)
        return
    _trigger_hit_flash()
    if _hurt_reaction_cooldown <= 0.0:
        _hurt_reaction_cooldown = 0.32
        if is_instance_valid(animator):
            if animator.has_method("play_hit_reaction"):
                animator.play_hit_reaction(float(amount))
            else:
                animator.play_action("hurt")

func _build_body() -> void:
    var model := CHARACTER_FACTORY.build_enemy_model(character_id)
    add_child(model)
    animator = model.get_node_or_null("Animator")
    _prepare_hit_flash(model)
    var shape := CollisionShape3D.new()
    var capsule_shape := CapsuleShape3D.new()
    capsule_shape.radius = 0.40
    capsule_shape.height = 1.65
    shape.shape = capsule_shape
    shape.position.y = 0.82
    add_child(shape)

func _prepare_hit_flash(model: Node) -> void:
    if not hit_flash_enabled:
        return
    _hit_flash_material = StandardMaterial3D.new()
    _hit_flash_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    _hit_flash_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    _hit_flash_material.albedo_color = Color(1.0, 0.12, 0.055, 0.0)
    _hit_flash_material.emission_enabled = true
    _hit_flash_material.emission = Color(1.0, 0.08, 0.025)
    _hit_flash_material.emission_energy_multiplier = 0.7
    for mesh_node in model.find_children("*", "GeometryInstance3D", true, false):
        var geometry := mesh_node as GeometryInstance3D
        if geometry != null:
            geometry.material_overlay = _hit_flash_material

func _trigger_hit_flash() -> void:
    if not hit_flash_enabled or not is_instance_valid(_hit_flash_material):
        return
    if is_instance_valid(_hit_flash_tween):
        _hit_flash_tween.kill()
    _hit_flash_material.albedo_color.a = 0.0
    _hit_flash_tween = create_tween()
    _hit_flash_tween.tween_property(_hit_flash_material, "albedo_color:a", 0.52, 0.045)
    _hit_flash_tween.tween_property(_hit_flash_material, "albedo_color:a", 0.0, 0.17)

func set_hit_flash_enabled(enabled: bool) -> void:
    hit_flash_enabled = enabled
    if not enabled:
        if is_instance_valid(_hit_flash_tween):
            _hit_flash_tween.kill()
        if is_instance_valid(_hit_flash_material):
            _hit_flash_material.albedo_color.a = 0.0

func _begin_death_lifecycle() -> void:
    windup_timer = 0.0
    attack_timer = 0.0
    velocity = Vector3.ZERO
    knockback = Vector3.ZERO
    remove_from_group("infected")
    set_collision_layer(0)
    set_collision_mask(0)
    for child in find_children("*", "CollisionShape3D", true, false):
        (child as CollisionShape3D).set_deferred("disabled", true)
    if is_instance_valid(animator) and animator.has_signal("action_finished"):
        animator.action_finished.connect(_on_animation_action_finished)
    var animation_duration := 0.0
    if is_instance_valid(animator) and animator.has_method("get_action_duration"):
        animation_duration = float(animator.get_action_duration("death"))
    var safe_cleanup_delay := maxf(death_cleanup_delay, animation_duration + 0.25)
    _death_cleanup_tween = create_tween()
    _death_cleanup_tween.tween_interval(safe_cleanup_delay)
    _death_cleanup_tween.tween_callback(_finalize_death)

func _on_animation_action_finished(action: String) -> void:
    if dead and action == "death":
        _finalize_death()

func _finalize_death() -> void:
    if _death_finalized:
        return
    _death_finalized = true
    if is_instance_valid(_death_cleanup_tween):
        _death_cleanup_tween.kill()
    queue_free()
