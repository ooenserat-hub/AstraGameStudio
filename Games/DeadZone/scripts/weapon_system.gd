extends Node3D
class_name DeadZoneWeaponSystem

signal weapon_changed(state: Dictionary)
signal shot_fired(weapon_id: String, hit: bool)
signal reload_completed(weapon_id: String)

const WEAPON_CATALOG := [
    {"id":"service_pistol","name":"Service Pistol","class":"pistol","damage":24,"range":32.0,"fire_interval":0.32,"magazine_size":12,"reserve_max":60,"reload_time":1.35,"spread_degrees":1.8,"pellets":1,"automatic":false},
    {"id":"patrol_rifle","name":"Patrol Rifle","class":"assault_rifle","damage":19,"range":58.0,"fire_interval":0.105,"magazine_size":30,"reserve_max":150,"reload_time":1.8,"spread_degrees":2.6,"pellets":1,"automatic":true},
    {"id":"pump_shotgun","name":"Pump Shotgun","class":"shotgun","damage":11,"range":19.0,"fire_interval":0.82,"magazine_size":6,"reserve_max":36,"reload_time":2.4,"spread_degrees":8.0,"pellets":7,"automatic":false},
    {"id":"bolt_sniper","name":"Bolt-action Rifle","class":"sniper_rifle","damage":86,"range":90.0,"fire_interval":1.25,"magazine_size":5,"reserve_max":25,"reload_time":2.1,"spread_degrees":0.35,"pellets":1,"automatic":false}
]

var inventory: Array[Dictionary] = []
var equipped_index := 0
var cooldown := 0.0
var reload_timer := 0.0
var owner_actor: Node3D
var visual_root: Node3D
var muzzle_light: OmniLight3D
var muzzle_timer := 0.0
var recoil_amount := 0.0

func initialize(actor: Node3D) -> void:
    owner_actor = actor
    inventory.clear()
    inventory.append(_make_weapon(0, 12, 48, true))
    inventory.append(_make_weapon(1, 30, 90, true))
    inventory.append(_make_weapon(2, 0, 0, false))
    inventory.append(_make_weapon(3, 0, 0, false))
    equipped_index = 0
    _build_weapon_visual()
    weapon_changed.emit(snapshot())

func _make_weapon(catalog_index: int, magazine: int, reserve: int, unlocked: bool) -> Dictionary:
    var data: Dictionary = WEAPON_CATALOG[catalog_index].duplicate(true)
    data["ammo_in_magazine"] = magazine
    data["reserve_ammo"] = reserve
    data["unlocked"] = unlocked
    return data

func tick(delta: float) -> void:
    cooldown = maxf(0.0, cooldown - delta)
    recoil_amount = move_toward(recoil_amount, 0.0, delta * 3.8)
    if is_instance_valid(visual_root):
        visual_root.rotation.x = -recoil_amount
    if muzzle_timer > 0.0:
        muzzle_timer = maxf(0.0, muzzle_timer - delta)
        if is_instance_valid(muzzle_light):
            muzzle_light.visible = muzzle_timer > 0.0
    if reload_timer > 0.0:
        reload_timer = maxf(0.0, reload_timer - delta)
        if reload_timer <= 0.0:
            _finish_reload()

func fire(origin_actor: Node3D, facing: Vector3) -> bool:
    if reload_timer > 0.0 or cooldown > 0.0 or inventory.is_empty():
        return false
    var weapon: Dictionary = inventory[equipped_index]
    if int(weapon.ammo_in_magazine) <= 0:
        return false
    weapon.ammo_in_magazine = int(weapon.ammo_in_magazine) - 1
    cooldown = float(weapon.fire_interval)
    recoil_amount = minf(0.22, recoil_amount + float(weapon.spread_degrees) * 0.012 + 0.035)
    _flash_muzzle()
    var hit := false
    var direction := facing.normalized()
    var origin := origin_actor.global_position + Vector3(0.0, 1.05, 0.0)
    var pellets := int(weapon.pellets)
    for pellet in range(pellets):
        var spread := deg_to_rad(float(weapon.spread_degrees))
        var angle := 0.0
        var vertical_angle := 0.0
        if pellets > 1:
            angle = lerpf(-spread, spread, float(pellet) / float(maxi(1, pellets - 1)))
            vertical_angle = randf_range(-spread * 0.35, spread * 0.35)
        elif spread > 0.0:
            angle = randf_range(-spread, spread)
            vertical_angle = randf_range(-spread, spread)
        var ray_direction := direction.rotated(Vector3.UP, angle).rotated(Vector3.RIGHT, vertical_angle).normalized()
        var query := PhysicsRayQueryParameters3D.create(origin, origin + ray_direction * float(weapon.range))
        var excluded: Array[RID] = []
        if origin_actor is CollisionObject3D:
            excluded.append((origin_actor as CollisionObject3D).get_rid())
        query.exclude = excluded
        query.collide_with_areas = false
        var result := origin_actor.get_world_3d().direct_space_state.intersect_ray(query)
        if result.is_empty():
            continue
        _spawn_impact_feedback(result)
        var target := result.get("collider") as Node
        if target != null and target.is_in_group("infected") and target.has_method("take_damage"):
            target.take_damage(int(weapon.damage))
            hit = true
    for infected in get_tree().get_nodes_in_group("infected"):
        if infected.has_method("hear_noise"):
            infected.hear_noise(origin, 36.0)
    shot_fired.emit(String(weapon.id), hit)
    weapon_changed.emit(snapshot())
    return true

func reload() -> bool:
    if inventory.is_empty() or reload_timer > 0.0:
        return false
    var weapon: Dictionary = inventory[equipped_index]
    var missing := int(weapon.magazine_size) - int(weapon.ammo_in_magazine)
    if missing <= 0 or int(weapon.reserve_ammo) <= 0:
        return false
    reload_timer = float(weapon.reload_time)
    return true

func _finish_reload() -> void:
    var weapon: Dictionary = inventory[equipped_index]
    var missing := int(weapon.magazine_size) - int(weapon.ammo_in_magazine)
    var loaded := mini(missing, int(weapon.reserve_ammo))
    weapon.ammo_in_magazine = int(weapon.ammo_in_magazine) + loaded
    weapon.reserve_ammo = int(weapon.reserve_ammo) - loaded
    reload_completed.emit(String(weapon.id))
    weapon_changed.emit(snapshot())

func cycle_weapon(direction: int = 1) -> bool:
    if inventory.is_empty():
        return false
    for step in range(1, inventory.size() + 1):
        var candidate := posmod(equipped_index + direction * step, inventory.size())
        if bool(inventory[candidate].unlocked):
            equipped_index = candidate
            reload_timer = 0.0
            cooldown = 0.0
            _build_weapon_visual()
            weapon_changed.emit(snapshot())
            return true
    return false

func is_automatic() -> bool:
    return not inventory.is_empty() and bool(inventory[equipped_index].automatic)

func _spawn_impact_feedback(hit: Dictionary) -> void:
    var scene: Node = get_tree().current_scene
    if scene == null and is_instance_valid(owner_actor):
        scene = owner_actor.get_parent()
    if scene == null:
        scene = get_tree().root
    var hit_position: Vector3 = hit.get("position", Vector3.ZERO)
    var hit_normal: Vector3 = hit.get("normal", Vector3.UP).normalized()
    if hit_normal.length_squared() < 0.001:
        hit_normal = Vector3.UP

    var effect := Node3D.new()
    scene.add_child(effect)
    effect.global_position = hit_position + hit_normal * 0.035

    var impact := MeshInstance3D.new()
    var sphere := SphereMesh.new()
    sphere.radius = 0.055
    sphere.height = 0.11
    impact.mesh = sphere
    var material := StandardMaterial3D.new()
    material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    material.albedo_color = Color(1.0, 0.68, 0.28, 0.95)
    material.emission_enabled = true
    material.emission = Color(1.0, 0.32, 0.08)
    material.emission_energy_multiplier = 2.0
    material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    impact.material_override = material
    impact.scale = Vector3.ONE * 0.65
    effect.add_child(impact)

    var impact_light := OmniLight3D.new()
    impact_light.light_color = Color(1.0, 0.48, 0.18)
    impact_light.light_energy = 0.8
    impact_light.omni_range = 1.4
    effect.add_child(impact_light)

    var tween := effect.create_tween()
    tween.set_parallel(true)
    tween.tween_property(impact, "scale", Vector3.ONE * 0.12, 0.12)
    tween.tween_property(material, "albedo_color:a", 0.0, 0.12)
    tween.tween_property(impact_light, "light_energy", 0.0, 0.12)
    tween.chain().tween_callback(effect.queue_free)
func _flash_muzzle() -> void:
    if not is_instance_valid(muzzle_light):
        return
    muzzle_light.visible = true
    muzzle_timer = 0.055
    muzzle_light.light_energy = 2.4

func _build_weapon_visual() -> void:
    for child in get_children():
        child.free()
    if inventory.is_empty():
        return
    var weapon: Dictionary = inventory[equipped_index]
    var root := Node3D.new()
    root.position = Vector3(0.0, 1.12, -0.48)
    add_child(root)
    visual_root = root
    var metal := StandardMaterial3D.new()
    metal.albedo_color = Color(0.12, 0.14, 0.15)
    metal.metallic = 0.72
    metal.roughness = 0.42
    var grip_material := StandardMaterial3D.new()
    grip_material.albedo_color = Color(0.09, 0.075, 0.06)
    grip_material.roughness = 0.92
    var body := MeshInstance3D.new()
    var body_mesh := BoxMesh.new()
    body_mesh.size = Vector3(0.16, 0.13, 0.48 if String(weapon["class"]) == "pistol" else 0.72)
    body.mesh = body_mesh
    body.material_override = metal
    root.add_child(body)
    var barrel := MeshInstance3D.new()
    var barrel_mesh := CylinderMesh.new()
    barrel_mesh.top_radius = 0.025
    barrel_mesh.bottom_radius = 0.025
    barrel_mesh.height = 0.32 if String(weapon["class"]) == "pistol" else 0.62
    barrel.mesh = barrel_mesh
    barrel.material_override = metal
    barrel.position.z = -0.34
    barrel.rotation_degrees.x = 90.0
    root.add_child(barrel)
    muzzle_light = OmniLight3D.new()
    muzzle_light.light_color = Color(1.0, 0.58, 0.2)
    muzzle_light.light_energy = 2.4
    muzzle_light.omni_range = 2.8
    muzzle_light.position = Vector3(0.0, 0.0, -0.72 if String(weapon["class"]) == "pistol" else -0.94)
    muzzle_light.visible = false
    root.add_child(muzzle_light)
    var grip := MeshInstance3D.new()
    var grip_mesh := BoxMesh.new()
    grip_mesh.size = Vector3(0.11, 0.22, 0.13)
    grip.mesh = grip_mesh
    grip.material_override = grip_material
    grip.position = Vector3(0.0, -0.14, 0.12)
    root.add_child(grip)

func unlock_weapon(weapon_id: String, starting_ammo: int = 0) -> bool:
    for index in range(inventory.size()):
        if String(inventory[index].id) == weapon_id:
            inventory[index].unlocked = true
            inventory[index].reserve_ammo = int(inventory[index].reserve_ammo) + maxi(0, starting_ammo)
            _build_weapon_visual()
            weapon_changed.emit(snapshot())
            return true
    return false

func add_ammo(weapon_class: String, amount: int) -> int:
    var remaining := maxi(0, amount)
    var accepted := 0
    for weapon in inventory:
        if String(weapon.get("class", "")) == weapon_class and bool(weapon.unlocked):
            var capacity := int(weapon.reserve_max) - int(weapon.reserve_ammo)
            var added := mini(capacity, remaining)
            weapon.reserve_ammo = int(weapon.reserve_ammo) + added
            accepted += added
            remaining -= added
            if remaining <= 0:
                break
    if accepted > 0:
        weapon_changed.emit(snapshot())
    return accepted

func snapshot() -> Dictionary:
    if inventory.is_empty():
        return {}
    var weapon: Dictionary = inventory[equipped_index]
    return {
        "id": weapon.id,
        "name": weapon.name,
        "class": weapon["class"],
        "ammo_in_magazine": weapon.ammo_in_magazine,
        "reserve_ammo": weapon.reserve_ammo,
        "magazine_size": weapon.magazine_size,
        "unlocked": weapon.unlocked,
        "reloading": reload_timer > 0.0
    }
