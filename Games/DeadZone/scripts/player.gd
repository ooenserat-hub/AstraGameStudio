extends CharacterBody3D
class_name AfterfallPlayer

signal health_changed(current: int, maximum: int)
signal scrap_changed(total: int)
signal survival_changed(state: Dictionary)
signal weapon_changed(state: Dictionary)
signal weapon_shot(hit: bool)
signal player_died

@export var move_speed := 6.2
@export var max_health := 100
@export var attack_damage := 45
@export var attack_range := 2.25
@export var attack_cooldown := 0.42
@export var sprint_multiplier := 1.55
@export var ambient_temperature_c := 18.0

const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")
const SURVIVAL_ENGINE = preload("res://scripts/survival_engine.gd")
const WEAPON_SYSTEM_SCRIPT = preload("res://scripts/weapon_system.gd")
const AIM_CONTROLLER = preload("res://scripts/aim_controller.gd")
const TRAVERSAL_ENGINE_SCRIPT = preload("res://scripts/traversal_engine.gd")

var character_id := "iron_warden"
var character_name := "Iron Warden"
var health := 100
var scrap := 0
var injury := 0.0
var attack_timer := 0.0
var invulnerability_timer := 0.0
var facing := Vector3.FORWARD
var aim_direction := Vector3.FORWARD
var dead := false
var animator: Node
var model_root: Node3D
var survival: AfterfallSurvivalEngine
var weapon_system: Node
var traversal: Variant
var _water_contacts: Dictionary = {}
var _anonymous_water_contact_counter := 0
var water_contact_count: int:
    get:
        return _water_contacts.size()
var active_vehicle: Node3D
var body_collision: CollisionShape3D

func _ready() -> void:
    health = max_health
    survival = SURVIVAL_ENGINE.new()
    weapon_system = WEAPON_SYSTEM_SCRIPT.new()
    add_child(weapon_system)
    weapon_system.initialize(self)
    weapon_system.weapon_changed.connect(_on_weapon_changed)
    weapon_system.shot_fired.connect(_on_weapon_shot_fired)
    traversal = TRAVERSAL_ENGINE_SCRIPT.new()
    add_child(traversal)
    traversal.mode_changed.connect(_on_traversal_mode_changed)
    traversal.oxygen_changed.connect(_on_traversal_oxygen_changed)
    add_to_group("player")
    _build_body()

func configure_character(data: Dictionary) -> void:
    character_id = String(data.id)
    character_name = String(data.name)
    max_health = int(data.health)
    health = max_health
    move_speed = float(data.speed)
    attack_damage = int(data.damage)
    attack_range = float(data.range)
    attack_cooldown = float(data.cooldown)

func select_character(index: int) -> void:
    if dead:
        return
    var data := CHARACTER_FACTORY.hero(index)
    configure_character(data)
    if is_instance_valid(model_root):
        model_root.queue_free()
    _build_body()
    health_changed.emit(health, max_health)

func _physics_process(delta: float) -> void:
    if dead:
        return
    if is_instance_valid(active_vehicle):
        return
    if active_vehicle != null:
        active_vehicle = null
    attack_timer = maxf(0.0, attack_timer - delta)
    weapon_system.tick(delta)
    invulnerability_timer = maxf(0.0, invulnerability_timer - delta)
    var input := Vector2(Input.get_action_strength("move_right") - Input.get_action_strength("move_left"), Input.get_action_strength("move_back") - Input.get_action_strength("move_forward"))
    if input.length_squared() > 1.0:
        input = input.normalized()
    var direction := Vector3(input.x, 0.0, input.y)
    var moving := direction.length_squared() > 0.001
    var sprinting := Input.is_action_pressed("sprint") and moving and survival.stamina > 1.0
    var survival_damage: int = survival.simulate(delta, moving, ambient_temperature_c, sprinting)
    if survival_damage > 0:
        take_damage(survival_damage)
    if Engine.get_physics_frames() % 15 == 0:
        survival_changed.emit(survival.snapshot())
    var traversal_was_active: bool = traversal.is_active()
    var dive_input: bool = Input.is_action_pressed("traversal_dive") or (Input.is_action_pressed("traversal_descend") and (traversal.mode == TRAVERSAL_ENGINE_SCRIPT.Mode.SWIM or traversal.mode == TRAVERSAL_ENGINE_SCRIPT.Mode.DIVE))
    var traversal_handled: bool = traversal.tick(self, delta, input, Input.is_action_pressed("traversal_descend"), dive_input, Input.is_action_just_pressed("traversal_action"))
    if not traversal_handled:
        var effective_speed := move_speed * survival.movement_multiplier()
        if sprinting:
            effective_speed *= sprint_multiplier
        velocity.x = direction.x * effective_speed
        velocity.z = direction.z * effective_speed
        if not is_on_floor():
            velocity.y -= 24.0 * delta
        else:
            velocity.y = 0.0
        if Input.is_action_just_pressed("jump") and is_on_floor():
            velocity.y = 7.2
        if moving:
            facing = direction.normalized()
            rotation.y = atan2(-facing.x, -facing.z)
    var aim_input := Vector2(
        Input.get_action_strength("aim_right") - Input.get_action_strength("aim_left"),
        Input.get_action_strength("aim_down") - Input.get_action_strength("aim_up")
    )
    var active_camera := get_viewport().get_camera_3d()
    aim_direction = AIM_CONTROLLER.choose_direction(aim_input, active_camera.global_basis if is_instance_valid(active_camera) else Basis.IDENTITY, facing)
    if aim_input.length_squared() > 0.04:
        rotation.y = atan2(-aim_direction.x, -aim_direction.z)
    if is_instance_valid(animator):
        animator.set_moving(moving)
    move_and_slide()
    if Input.is_action_just_pressed("vehicle_interact"):
        _try_vehicle_interaction()
    if Input.is_action_just_pressed("traversal_action") and not traversal_was_active and not traversal.is_active():
        _try_start_traversal()
    if Input.is_action_just_pressed("deploy_parachute"):
        if not traversal.deploy_parachute(self) and is_on_floor():
            velocity.y = 7.2
    if Input.is_action_just_pressed("attack"):
        attack()
    if Input.is_action_pressed("fire_weapon") and (weapon_system.is_automatic() or Input.is_action_just_pressed("fire_weapon")):
        weapon_system.fire(self, aim_direction)
    if Input.is_action_just_pressed("reload_weapon") and weapon_system.reload():
        if is_instance_valid(animator):
            animator.play_action("reload")
    if Input.is_action_just_pressed("weapon_next"):
        weapon_system.cycle_weapon(1)
    if Input.is_action_just_pressed("weapon_previous"):
        weapon_system.cycle_weapon(-1)
    if Input.is_action_just_pressed("use_food") and survival.consume_food():
        survival_changed.emit(survival.snapshot())
    if Input.is_action_just_pressed("use_water") and survival.consume_water():
        survival_changed.emit(survival.snapshot())

func enter_vehicle(vehicle_node: Node3D) -> bool:
    if dead or is_instance_valid(active_vehicle) or not is_instance_valid(vehicle_node):
        return false
    if traversal.is_active():
        traversal.detach(self)
    active_vehicle = vehicle_node
    if is_instance_valid(model_root):
        model_root.visible = false
    if is_instance_valid(body_collision):
        body_collision.set_deferred("disabled", true)
    return true

func exit_vehicle(exit_position: Vector3) -> void:
    active_vehicle = null
    global_position = exit_position
    velocity = Vector3.ZERO
    if is_instance_valid(model_root):
        model_root.visible = true
    if is_instance_valid(body_collision):
        body_collision.set_deferred("disabled", false)

func _try_vehicle_interaction() -> void:
    if is_instance_valid(active_vehicle):
        if active_vehicle.has_method("exit_driver"):
            active_vehicle.exit_driver()
        return
    var nearest: Node3D
    var nearest_distance := 4.8
    for candidate in get_tree().get_nodes_in_group("ground_vehicles"):
        if not candidate is Node3D or not candidate.has_method("enter_driver"):
            continue
        var distance := global_position.distance_to(candidate.global_position)
        if distance < nearest_distance:
            nearest = candidate
            nearest_distance = distance
    if is_instance_valid(nearest):
        nearest.enter_driver(self)

func _try_start_traversal() -> void:
    var origin := global_position + Vector3.UP * 1.1
    var finish := origin + facing.normalized() * 2.8
    var query := PhysicsRayQueryParameters3D.create(origin, finish)
    query.exclude = [get_rid()]
    query.collide_with_areas = true
    var result := get_world_3d().direct_space_state.intersect_ray(query)
    if result.is_empty():
        return
    var collider: Object = result.get("collider")
    if not is_instance_valid(collider):
        return
    if collider.is_in_group("climbable"):
        traversal.begin_climb(self, result.get("position", global_position), result.get("normal", Vector3.BACK))
    elif collider.is_in_group("rappel_anchor"):
        traversal.begin_rappel(self, collider.global_position, 22.0)
    elif collider.is_in_group("fast_rope_anchor"):
        traversal.begin_fast_rope(self, collider.global_position, 18.0)
    elif collider.is_in_group("zipline_anchor"):
        var endpoint: Variant = collider.get_meta("zipline_end", Vector3.ZERO)
        if endpoint is Vector3:
            traversal.attach_zipline(self, collider.global_position, endpoint)

func activate_traversal_anchor(anchor: Node3D) -> bool:
    if not is_instance_valid(anchor) or not anchor.is_in_group("traversal_anchor"):
        return false
    var anchor_type := String(anchor.get_meta("traversal_type", ""))
    match anchor_type:
        "rappel":
            return traversal.begin_rappel(self, anchor.global_position, float(anchor.get_meta("rope_length", 22.0)))
        "fast_rope":
            return traversal.begin_fast_rope(self, anchor.global_position, float(anchor.get_meta("rope_length", 18.0)))
        "zipline":
            var endpoint: Variant = anchor.get_meta("zipline_end", Vector3.ZERO)
            if endpoint is Vector3:
                return traversal.attach_zipline(self, anchor.global_position, endpoint)
        "climb":
            return traversal.begin_climb(self, anchor.global_position, anchor.global_basis.z)
    return false

func enter_water(surface_y: float, source_id: int = 0) -> void:
    var contact_id := source_id
    if contact_id <= 0:
        _anonymous_water_contact_counter += 1
        contact_id = -_anonymous_water_contact_counter
    _water_contacts[contact_id] = surface_y
    traversal.enter_water(surface_y)

func exit_water(source_id: int = 0) -> void:
    var contact_id := source_id
    if contact_id <= 0:
        var contact_ids: Array = _water_contacts.keys()
        for index in range(contact_ids.size() - 1, -1, -1):
            var candidate_id := int(contact_ids[index])
            if candidate_id < 0:
                contact_id = candidate_id
                break
    if contact_id == 0 or not _water_contacts.has(contact_id):
        return
    _water_contacts.erase(contact_id)
    if _water_contacts.is_empty():
        traversal.exit_water()
        return
    var remaining_ids: Array = _water_contacts.keys()
    traversal.enter_water(float(_water_contacts[remaining_ids.back()]))

func _on_traversal_mode_changed(_previous: int, current: int) -> void:
    if not is_instance_valid(animator):
        return
    var pose := "ground"
    match current:
        TRAVERSAL_ENGINE_SCRIPT.Mode.CLIMB:
            pose = "climb"
        TRAVERSAL_ENGINE_SCRIPT.Mode.RAPPEL, TRAVERSAL_ENGINE_SCRIPT.Mode.FAST_ROPE:
            pose = "rappel"
        TRAVERSAL_ENGINE_SCRIPT.Mode.ZIPLINE:
            pose = "zipline"
        TRAVERSAL_ENGINE_SCRIPT.Mode.PARACHUTE:
            pose = "parachute"
        TRAVERSAL_ENGINE_SCRIPT.Mode.SWIM:
            pose = "swim"
        TRAVERSAL_ENGINE_SCRIPT.Mode.DIVE:
            pose = "dive"
    animator.set_traversal_pose(pose)
    survival_changed.emit({"traversal": traversal.snapshot(), "survival": survival.snapshot()})

func _on_traversal_oxygen_changed(current: float, maximum: float) -> void:
    survival_changed.emit({"oxygen": current, "max_oxygen": maximum, "traversal": traversal.snapshot()})
func apply_injury(severity: float) -> void:
    injury = clampf(injury + maxf(0.0, severity), 0.0, 100.0)
    move_speed = maxf(2.5, move_speed - severity * 0.025)

func _build_body() -> void:
    model_root = CHARACTER_FACTORY.build_hero_model(character_id)
    add_child(model_root)
    animator = model_root.get_node_or_null("Animator")
    var shape := CollisionShape3D.new()
    var capsule_shape := CapsuleShape3D.new()
    capsule_shape.radius = 0.38
    capsule_shape.height = 1.75
    shape.name = "PlayerCollision"
    shape.shape = capsule_shape
    shape.position.y = 0.88
    add_child(shape)
    body_collision = shape

func attack() -> void:
    if attack_timer > 0.0:
        return
    attack_timer = attack_cooldown
    if is_instance_valid(animator):
        animator.play_action("attack")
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
    if is_instance_valid(animator):
        animator.play_action("hurt")
    if health <= 0:
        dead = true
        if is_instance_valid(animator):
            animator.play_action("death")
        player_died.emit()

func get_survival_state() -> Dictionary:
    return survival.snapshot() if survival != null else {}

func get_weapon_state() -> Dictionary:
    return weapon_system.snapshot() if is_instance_valid(weapon_system) else {}

func get_traversal_state() -> Dictionary:
    return traversal.snapshot() if is_instance_valid(traversal) else {}

func _on_weapon_changed(state: Dictionary) -> void:
    weapon_changed.emit(state)

func _on_weapon_shot_fired(_weapon_id: String, hit: bool) -> void:
    weapon_shot.emit(hit)
    if is_instance_valid(animator):
        animator.play_action("fire")

func collect_weapon_pickup(weapon_id: String, ammo_class: String, amount: int) -> bool:
    var collected := false
    if not weapon_id.is_empty():
        collected = weapon_system.unlock_weapon(weapon_id, amount)
    elif not ammo_class.is_empty():
        collected = weapon_system.add_ammo(ammo_class, amount) > 0
    return collected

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
