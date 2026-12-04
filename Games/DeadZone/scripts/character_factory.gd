extends RefCounted
class_name AfterfallCharacterFactory

const CHARACTER_ASSET_ADAPTER = preload("res://scripts/character_asset_adapter.gd")

const HEROES := [
    {"id":"iron_warden","name":"Iron Warden","role":"Vanguard","health":145,"speed":5.2,"damage":58,"range":2.35,"cooldown":0.58,"primary":Color(0.19,0.24,0.25),"secondary":Color(0.43,0.47,0.45),"accent":Color(0.72,0.39,0.16),"gear":"armor"},
    {"id":"shadow_hunter","name":"Shadow Hunter","role":"Scout","health":85,"speed":7.6,"damage":34,"range":2.7,"cooldown":0.28,"primary":Color(0.12,0.16,0.19),"secondary":Color(0.27,0.31,0.32),"accent":Color(0.66,0.72,0.66),"gear":"hood"},
    {"id":"plague_doctor","name":"Plague Doctor","role":"Medic","health":105,"speed":5.8,"damage":40,"range":2.4,"cooldown":0.44,"primary":Color(0.22,0.25,0.21),"secondary":Color(0.48,0.43,0.31),"accent":Color(0.74,0.66,0.42),"gear":"mask"},
    {"id":"ash_berserker","name":"Ash Berserker","role":"Bruiser","health":125,"speed":6.0,"damage":72,"range":2.15,"cooldown":0.72,"primary":Color(0.28,0.17,0.14),"secondary":Color(0.43,0.32,0.26),"accent":Color(0.69,0.23,0.12),"gear":"heavy"},
    {"id":"field_engineer","name":"Field Engineer","role":"Technician","health":110,"speed":5.9,"damage":43,"range":2.35,"cooldown":0.42,"primary":Color(0.30,0.29,0.20),"secondary":Color(0.48,0.39,0.23),"accent":Color(0.85,0.59,0.18),"gear":"tool"},
    {"id":"last_sentinel","name":"Last Sentinel","role":"Defender","health":135,"speed":5.1,"damage":48,"range":2.45,"cooldown":0.52,"primary":Color(0.18,0.24,0.29),"secondary":Color(0.36,0.43,0.46),"accent":Color(0.25,0.58,0.72),"gear":"shield"},
    {"id":"dust_runner","name":"Dust Runner","role":"Survivor","health":95,"speed":7.0,"damage":38,"range":2.25,"cooldown":0.34,"primary":Color(0.38,0.28,0.18),"secondary":Color(0.53,0.43,0.30),"accent":Color(0.74,0.57,0.28),"gear":"scavenger"},
    {"id":"dusk_exorcist","name":"Dusk Exorcist","role":"Disruptor","health":100,"speed":6.1,"damage":52,"range":2.55,"cooldown":0.48,"primary":Color(0.18,0.17,0.25),"secondary":Color(0.35,0.32,0.42),"accent":Color(0.42,0.67,0.72),"gear":"relic"}
]

const ENEMIES := [
    {"id":"hollow_man","name":"The Hollow Man","role":"Stalker","health":65,"speed":2.7,"damage":10,"primary":Color(0.27,0.30,0.29),"secondary":Color(0.12,0.14,0.14),"accent":Color(0.72,0.12,0.09),"shape":"tall"},
    {"id":"blood_reaper","name":"Blood Reaper","role":"Leech","health":78,"speed":3.8,"damage":8,"primary":Color(0.30,0.13,0.14),"secondary":Color(0.16,0.12,0.13),"accent":Color(0.78,0.12,0.10),"shape":"lean"},
    {"id":"the_abomination","name":"The Abomination","role":"Brute","health":190,"speed":1.65,"damage":22,"primary":Color(0.27,0.32,0.24),"secondary":Color(0.18,0.22,0.18),"accent":Color(0.78,0.31,0.12),"shape":"brute"},
    {"id":"night_stalker","name":"Night Stalker","role":"Ambusher","health":58,"speed":4.2,"damage":12,"primary":Color(0.12,0.16,0.17),"secondary":Color(0.20,0.24,0.23),"accent":Color(0.82,0.69,0.31),"shape":"low"},
    {"id":"screamer","name":"The Screamer","role":"Disruptor","health":72,"speed":2.5,"damage":7,"primary":Color(0.38,0.34,0.28),"secondary":Color(0.20,0.18,0.17),"accent":Color(0.90,0.76,0.54),"shape":"thin"},
    {"id":"spitter","name":"Rot Spitter","role":"Ranged","health":82,"speed":2.0,"damage":13,"primary":Color(0.25,0.34,0.20),"secondary":Color(0.17,0.23,0.16),"accent":Color(0.67,0.78,0.22),"shape":"hunched"},
    {"id":"pale_wraith","name":"Pale Wraith","role":"Phaser","health":60,"speed":3.4,"damage":11,"primary":Color(0.45,0.49,0.46),"secondary":Color(0.27,0.31,0.30),"accent":Color(0.54,0.77,0.82),"shape":"veil"},
    {"id":"grave_matriarch","name":"Grave Matriarch","role":"Alpha","health":240,"speed":2.15,"damage":18,"primary":Color(0.25,0.19,0.20),"secondary":Color(0.39,0.29,0.27),"accent":Color(0.78,0.22,0.19),"shape":"queen"},
    {"id":"the_revenant","name":"The Revenant","role":"Pursuer","health":118,"speed":3.65,"damage":15,"primary":Color(0.13,0.19,0.16),"secondary":Color(0.24,0.30,0.24),"accent":Color(0.78,0.13,0.08),"shape":"revenant"}
]

static func hero(index: int) -> Dictionary:
    return HEROES[posmod(index, HEROES.size())].duplicate(true)

static func enemy(index: int) -> Dictionary:
    return ENEMIES[posmod(index, ENEMIES.size())].duplicate(true)

static func build_hero_model(character_id: String) -> Node3D:
    var data := _find(HEROES, character_id)
    var rigged := CHARACTER_ASSET_ADAPTER.build_hero(data)
    if rigged != null:
        return rigged
    return _build_humanoid(data, false)

static func build_enemy_model(character_id: String) -> Node3D:
    var data := _find(ENEMIES, character_id)
    var rigged := CHARACTER_ASSET_ADAPTER.build_enemy(data)
    if rigged != null:
        return rigged
    return _build_humanoid(data, true)

static func _find(roster: Array, character_id: String) -> Dictionary:
    for item in roster:
        if item.id == character_id:
            return item.duplicate(true)
    return roster[0].duplicate(true)

static func _build_humanoid(data: Dictionary, infected: bool) -> Node3D:
    var rig := Node3D.new()
    rig.name = String(data.id).to_pascal_case() + "Rig"
    rig.set_meta("character_id", data.id)
    rig.set_meta("display_name", data.name)
    rig.set_meta("role", data.role)
    rig.set_meta("is_infected", infected)

    var primary := _mat(data.primary, 0.88)
    var secondary := _mat(data.secondary, 0.76)
    var accent := _mat(data.accent, 0.52)
    var skin := _mat(Color(0.40,0.34,0.28) if infected else Color(0.58,0.47,0.38), 0.9)
    var scale_body := 1.0
    var shape := String(data.get("shape", "human"))
    if shape == "brute" or shape == "queen":
        scale_body = 1.24
    elif shape == "tall":
        scale_body = 1.12
    elif shape == "low" or shape == "hunched":
        scale_body = 0.86

    var torso := _pivot(rig, "Torso", Vector3(0, 1.05 * scale_body, 0))
    _capsule(torso, Vector3(0, 0.0, 0), 0.37 * scale_body, 0.78 * scale_body, primary)
    _box(torso, Vector3(0, 0.02, -0.035), Vector3(0.70, 0.34, 0.42) * scale_body, secondary)
    var chest := _box(torso, Vector3(0, 0.10, -0.25), Vector3(0.38, 0.32, 0.08), accent if not infected else secondary)
    chest.name = "ChestInsignia"

    var head_pivot := _pivot(torso, "HeadPivot", Vector3(0, 0.57 * scale_body, 0))
    var head_radius := 0.235 * scale_body
    _sphere(head_pivot, Vector3(0, 0.10, 0), head_radius, skin)
    if infected:
        _box(head_pivot, Vector3(0, 0.13, -0.19), Vector3(0.20, 0.07, 0.08), accent)
        _sphere(head_pivot, Vector3(-0.09,0.15,-0.19), 0.035, accent)
        _sphere(head_pivot, Vector3(0.09,0.15,-0.19), 0.035, accent)
    else:
        _capsule(head_pivot, Vector3(0,0.16,0.015), 0.25, 0.16, secondary)
        _box(head_pivot, Vector3(0,0.04,-0.205), Vector3(0.30,0.12,0.08), accent if data.gear == "mask" else secondary)

    var arm_l := _pivot(torso, "ArmLeft", Vector3(-0.47 * scale_body, 0.28, 0))
    var arm_r := _pivot(torso, "ArmRight", Vector3(0.47 * scale_body, 0.28, 0))
    _capsule(arm_l, Vector3(0,-0.27,0), 0.14 * scale_body, 0.58 * scale_body, secondary)
    _capsule(arm_r, Vector3(0,-0.27,0), 0.14 * scale_body, 0.58 * scale_body, secondary)
    _sphere(arm_l, Vector3(0,-0.54,0), 0.13, skin)
    _sphere(arm_r, Vector3(0,-0.54,0), 0.13, skin)

    var leg_l := _pivot(rig, "LegLeft", Vector3(-0.20 * scale_body, 0.60 * scale_body, 0))
    var leg_r := _pivot(rig, "LegRight", Vector3(0.20 * scale_body, 0.60 * scale_body, 0))
    _capsule(leg_l, Vector3(0,-0.29,0), 0.17 * scale_body, 0.66 * scale_body, primary)
    _capsule(leg_r, Vector3(0,-0.29,0), 0.17 * scale_body, 0.66 * scale_body, primary)
    _box(leg_l, Vector3(0,-0.57,-0.08), Vector3(0.28,0.13,0.42), secondary)
    _box(leg_r, Vector3(0,-0.57,-0.08), Vector3(0.28,0.13,0.42), secondary)

    if not infected:
        _add_hero_gear(rig, torso, head_pivot, data)
    else:
        _add_infected_features(rig, torso, head_pivot, data)

    var animator := Node.new()
    animator.name = "Animator"
    animator.set_script(load("res://scripts/character_animator.gd"))
    rig.add_child(animator)
    animator.set("torso", torso)
    animator.set("head_pivot", head_pivot)
    animator.set("arm_left", arm_l)
    animator.set("arm_right", arm_r)
    animator.set("leg_left", leg_l)
    animator.set("leg_right", leg_r)
    animator.set("infected", infected)
    return rig

static func _add_hero_gear(rig: Node3D, torso: Node3D, head: Node3D, data: Dictionary) -> void:
    var gear := String(data.gear)
    var metal := _mat(Color(0.30,0.34,0.35), 0.38)
    if gear == "armor" or gear == "shield" or gear == "heavy":
        _box(torso, Vector3(-0.38,0.27,0), Vector3(0.20,0.24,0.30), metal)
        _box(torso, Vector3(0.38,0.27,0), Vector3(0.20,0.24,0.30), metal)
        _box(torso, Vector3(0,0.02,0.23), Vector3(0.46,0.42,0.12), metal)
    if gear == "hood":
        _sphere(head, Vector3(0,0.15,0.02), 0.29, _mat(Color(0.09,0.12,0.14),0.95))
    if gear == "mask":
        _box(head, Vector3(0,-0.02,-0.22), Vector3(0.24,0.28,0.20), _mat(Color(0.16,0.19,0.18),0.7))
        _box(head, Vector3(0,-0.16,-0.30), Vector3(0.09,0.22,0.10), _mat(Color(0.35,0.37,0.34),0.7))
    if gear == "tool":
        _box(torso, Vector3(-0.30,-0.10,0.24), Vector3(0.18,0.34,0.16), _mat(Color(0.74,0.48,0.16),0.6))
    if gear == "scavenger":
        _box(torso, Vector3(-0.31,0.0,0.23), Vector3(0.30,0.36,0.20), _mat(Color(0.37,0.27,0.16),0.9))
    if gear == "relic":
        _box(torso, Vector3(0,0.32,0.24), Vector3(0.12,0.36,0.08), _mat(Color(0.40,0.70,0.76),0.3))
    if gear == "shield":
        _box(torso, Vector3(0.62,0.05,0.05), Vector3(0.12,0.62,0.46), metal)
    if gear == "heavy":
        _box(torso, Vector3(0,0.43,0), Vector3(0.64,0.18,0.48), metal)
    _box(rig, Vector3(0,0.13,0.04), Vector3(0.48,0.12,0.42), _mat(Color(0.10,0.12,0.13),0.8))

static func _add_infected_features(rig: Node3D, torso: Node3D, head: Node3D, data: Dictionary) -> void:
    var shape := String(data.shape)
    if shape == "brute" or shape == "queen":
        _box(torso, Vector3(0,0.25,0.02), Vector3(0.95,0.36,0.56), _mat(data.secondary,0.95))
    if shape == "tall":
        _capsule(torso, Vector3(0,0.32,0.02), 0.12, 0.52, _mat(data.primary,0.95))
    if shape == "low":
        torso.rotation.x = -0.24
    if shape == "veil":
        _box(head, Vector3(0,-0.12,0.08), Vector3(0.52,0.38,0.12), _mat(data.secondary,1.0))
    if shape == "queen":
        for side in [-1.0,1.0]:
            _capsule(head, Vector3(side*0.22,0.35,0), 0.055, 0.40, _mat(data.accent,0.8))
    if shape == "hunched":
        torso.rotation.x = -0.18
    for side in [-1.0,1.0]:
        _sphere(head, Vector3(side*0.09,0.14,-0.19), 0.04, _mat(data.accent,0.3))

static func _pivot(parent: Node3D, node_name: String, at: Vector3) -> Node3D:
    var node := Node3D.new()
    node.name = node_name
    node.position = at
    parent.add_child(node)
    return node

static func _mat(color: Color, roughness: float) -> StandardMaterial3D:
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.roughness = roughness
    return material

static func _box(parent: Node3D, at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
    var mesh := BoxMesh.new()
    mesh.size = size
    var instance := MeshInstance3D.new()
    instance.mesh = mesh
    instance.material_override = material
    instance.position = at
    parent.add_child(instance)
    return instance

static func _sphere(parent: Node3D, at: Vector3, radius: float, material: Material) -> MeshInstance3D:
    var mesh := SphereMesh.new()
    mesh.radius = radius
    mesh.height = radius * 2.0
    var instance := MeshInstance3D.new()
    instance.mesh = mesh
    instance.material_override = material
    instance.position = at
    parent.add_child(instance)
    return instance

static func _capsule(parent: Node3D, at: Vector3, radius: float, height: float, material: Material) -> MeshInstance3D:
    var mesh := CapsuleMesh.new()
    mesh.radius = radius
    mesh.height = height
    var instance := MeshInstance3D.new()
    instance.mesh = mesh
    instance.material_override = material
    instance.position = at
    parent.add_child(instance)
    return instance
