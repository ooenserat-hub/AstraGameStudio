extends RefCounted
class_name AfterfallCharacterAssetAdapter

const MALE_MODEL: PackedScene = preload("res://assets/third_party/quaternius_universal_base/Superhero_Male_FullBody.gltf")
const FEMALE_MODEL: PackedScene = preload("res://assets/third_party/quaternius_universal_base/Superhero_Female_FullBody.gltf")
const UAL1_LIBRARY: AnimationLibrary = preload("res://assets/third_party/quaternius_universal_base/UAL1_AnimationLibrary.tres")
const UAL2_LIBRARY: AnimationLibrary = preload("res://assets/third_party/quaternius_universal_base/UAL2_AnimationLibrary.tres")
const ANIMATOR_SCRIPT = preload("res://scripts/character_animator.gd")

const FEMALE_HEROES := ["shadow_hunter", "plague_doctor", "field_engineer", "dusk_exorcist"]
const FEMALE_INFECTED := ["blood_reaper", "pale_wraith", "grave_matriarch"]
const KINEMIQ_INFECTED := ["the_revenant"]
const KINEMIQ_MODEL: PackedScene = preload("res://assets/third_party/kinemiq_cc0/KinemIQ_Mannequin.glb")

static func build_hero(data: Dictionary) -> Node3D:
    return _build_character(data, false)

static func build_enemy(data: Dictionary) -> Node3D:
    return _build_character(data, true)

static func _build_character(data: Dictionary, infected: bool) -> Node3D:
    var character_id := String(data.get("id", ""))
    if infected and KINEMIQ_INFECTED.has(character_id):
        return _build_kinemiq_infected(data)
    var use_female := FEMALE_INFECTED.has(character_id) if infected else FEMALE_HEROES.has(character_id)
    var packed: PackedScene = FEMALE_MODEL if use_female else MALE_MODEL
    var model := packed.instantiate() as Node3D
    if model == null:
        return null
    model.name = character_id.to_pascal_case() + "Rigged"
    model.set_meta("character_id", character_id)
    model.set_meta("display_name", String(data.get("name", character_id)))
    model.set_meta("role", String(data.get("role", "")))
    model.set_meta("is_infected", infected)
    model.set_meta("asset_source", "Quaternius Universal Base Characters - Standard")
    model.set_meta("asset_license", "CC0-1.0")
    model.set_meta("skeleton_contract", "Quaternius UAL1 Humanoid / 65 bones")
    model.set_meta("visual_variant", "female" if use_female else "male")

    var skeleton := model.find_child("Skeleton3D", true, false) as Skeleton3D
    if skeleton == null or skeleton.get_bone_count() != 65:
        model.free()
        return null

    var animation_player := AnimationPlayer.new()
    animation_player.name = "AnimationPlayer"
    animation_player.root_node = NodePath("..")
    model.add_child(animation_player)

    var animator := Node.new()
    animator.name = "Animator"
    animator.set_script(ANIMATOR_SCRIPT)
    animator.set("infected", infected)
    model.add_child(animator)
    var configuration: Dictionary = animator.configure_quaternius(animation_player, skeleton, infected, UAL1_LIBRARY, UAL2_LIBRARY)
    if not configuration.get("success", false):
        model.free()
        return null
    model.set_meta("animation_profile", configuration.get("profile", "unknown"))
    model.set_meta("animation_count", configuration.get("loaded", 0))
    model.set_meta("mapped_animation_tracks", configuration.get("mapped_tracks", 0))
    model.set_meta("one_shot_animation_count", configuration.get("one_shot_clips", 0))

    if infected:
        _apply_infected_visuals(model, skeleton, data)
    else:
        _apply_hero_gear(skeleton, data)
    return model

static func _build_kinemiq_infected(data: Dictionary) -> Node3D:
    var model := KINEMIQ_MODEL.instantiate() as Node3D
    if model == null:
        return null
    var character_id := String(data.get("id", "the_revenant"))
    model.name = character_id.to_pascal_case() + "Rigged"
    model.set_meta("character_id", character_id)
    model.set_meta("display_name", String(data.get("name", "The Revenant")))
    model.set_meta("role", String(data.get("role", "Pursuer")))
    model.set_meta("is_infected", true)
    model.set_meta("asset_source", "KinemIQ Free Animation Pack / Universal Mannequin")
    model.set_meta("asset_license", "CC0-1.0")
    model.set_meta("skeleton_contract", "KinemIQ Universal Humanoid / 66 bones")
    model.set_meta("visual_variant", "kinemiq_male")

    var skeleton := model.find_child("Skeleton3D", true, false) as Skeleton3D
    var animation_player := model.find_child("AnimationPlayer", true, false) as AnimationPlayer
    if skeleton == null or skeleton.get_bone_count() != 66 or animation_player == null:
        model.free()
        return null

    var animator := Node.new()
    animator.name = "Animator"
    animator.set_script(ANIMATOR_SCRIPT)
    animator.set("infected", true)
    model.add_child(animator)
    var configuration: Dictionary = animator.configure_rigged(animation_player, skeleton, true)
    if not configuration.get("success", false):
        model.free()
        return null
    model.set_meta("animation_profile", configuration.get("profile", "unknown"))
    model.set_meta("animation_count", configuration.get("loaded", 0))
    model.set_meta("mapped_animation_tracks", configuration.get("mapped_tracks", 0))
    model.set_meta("one_shot_animation_count", 0)
    _apply_infected_visuals(model, skeleton, data)
    return model

static func _apply_infected_visuals(model: Node3D, skeleton: Skeleton3D, data: Dictionary) -> void:
    _attach_sphere(skeleton, "Head", "InfectedEyeL", Vector3(-0.075, 0.02, -0.12), 0.028, Color(0.92, 0.035, 0.015))
    _attach_sphere(skeleton, "Head", "InfectedEyeR", Vector3(0.075, 0.02, -0.12), 0.028, Color(0.92, 0.035, 0.015))
    _attach_box(skeleton, "spine_02", "InfectedChestLesion", Vector3(0.18, 0.15, 0.035), Vector3(0.08, -0.01, -0.105), Color(0.31, 0.12, 0.10))
    _attach_spike(skeleton, "lowerarm_l", "InfectedClawL", Vector3(-0.02, -0.23, -0.015), Color(0.34, 0.39, 0.28))
    _attach_spike(skeleton, "lowerarm_r", "InfectedClawR", Vector3(0.02, -0.23, -0.015), Color(0.34, 0.39, 0.28))
    match String(data.get("shape", "normal")):
        "brute":
            model.scale = Vector3.ONE * 1.16
            _attach_box(skeleton, "clavicle_l", "InfectedBruteShoulderL", Vector3(0.22, 0.18, 0.24), Vector3.ZERO, Color(0.25, 0.31, 0.23))
            _attach_box(skeleton, "clavicle_r", "InfectedBruteShoulderR", Vector3(0.22, 0.18, 0.24), Vector3.ZERO, Color(0.25, 0.31, 0.23))
        "tall":
            model.scale = Vector3(0.96, 1.13, 0.96)
        "low", "hunched":
            model.scale = Vector3(1.05, 0.91, 1.0)
        "queen":
            model.scale = Vector3.ONE * 1.10
            _attach_spike(skeleton, "Head", "MatriarchHornL", Vector3(-0.16, 0.20, 0.02), Color(0.52, 0.19, 0.15))
            _attach_spike(skeleton, "Head", "MatriarchHornR", Vector3(0.16, 0.20, 0.02), Color(0.52, 0.19, 0.15))
        "revenant":
            model.scale = Vector3.ONE * 1.08
            _attach_spike(skeleton, "Head", "RevenantCrownSpine", Vector3(0.0, 0.23, 0.01), Color(0.39, 0.16, 0.13))
            _attach_box(skeleton, "spine_03", "RevenantRibPlate", Vector3(0.34, 0.23, 0.09), Vector3(0.0, 0.02, -0.10), Color(0.19, 0.25, 0.20))
        "veil":
            model.scale = Vector3(0.96, 1.02, 0.96)
            _attach_box(skeleton, "Head", "WraithFaceVeil", Vector3(0.42, 0.32, 0.06), Vector3(0.0, -0.08, -0.12), Color(0.47, 0.52, 0.48))

static func _apply_hero_gear(skeleton: Skeleton3D, data: Dictionary) -> void:
    var gear := String(data.get("gear", ""))
    var accent: Color = data.get("accent", Color(0.7, 0.55, 0.3))
    match gear:
        "armor":
            _attach_box(skeleton, "spine_02", "WardenChestPlate", Vector3(0.42, 0.30, 0.12), Vector3(0.0, 0.02, -0.12), Color(0.24, 0.31, 0.33))
            _attach_box(skeleton, "clavicle_l", "WardenShoulderL", Vector3(0.22, 0.17, 0.23), Vector3.ZERO, accent)
            _attach_box(skeleton, "clavicle_r", "WardenShoulderR", Vector3(0.22, 0.17, 0.23), Vector3.ZERO, accent)
        "hood":
            _attach_box(skeleton, "Head", "HunterFaceWrap", Vector3(0.24, 0.12, 0.16), Vector3(0.0, -0.10, -0.12), Color(0.12, 0.16, 0.18))
        "mask":
            _attach_box(skeleton, "Head", "DoctorRespirator", Vector3(0.22, 0.17, 0.15), Vector3(0.0, -0.08, -0.13), Color(0.20, 0.24, 0.22))
        "heavy":
            _attach_box(skeleton, "spine_02", "BerserkerChestPlate", Vector3(0.48, 0.32, 0.14), Vector3(0.0, 0.0, -0.13), Color(0.32, 0.20, 0.16))
            _attach_box(skeleton, "clavicle_l", "BerserkerShoulderL", Vector3(0.27, 0.20, 0.27), Vector3.ZERO, accent)
            _attach_box(skeleton, "clavicle_r", "BerserkerShoulderR", Vector3(0.27, 0.20, 0.27), Vector3.ZERO, accent)
        "tool":
            _attach_box(skeleton, "spine_02", "EngineerUtilityPack", Vector3(0.30, 0.34, 0.16), Vector3(0.0, 0.02, 0.18), Color(0.75, 0.48, 0.16))
        "shield":
            _attach_box(skeleton, "lowerarm_l", "SentinelForearmShield", Vector3(0.18, 0.42, 0.32), Vector3(-0.02, -0.03, 0.04), Color(0.22, 0.39, 0.49))
        "scavenger":
            _attach_box(skeleton, "spine_02", "RunnerScavengerPack", Vector3(0.34, 0.40, 0.18), Vector3(0.0, 0.02, 0.18), Color(0.42, 0.30, 0.18))
        "relic":
            _attach_box(skeleton, "spine_02", "ExorcistRelic", Vector3(0.10, 0.34, 0.08), Vector3(0.0, 0.02, -0.16), accent)

static func _attach_box(skeleton: Skeleton3D, bone: String, node_name: String, size: Vector3, offset: Vector3, color: Color) -> void:
    if skeleton.find_bone(bone) < 0:
        return
    var attachment := BoneAttachment3D.new()
    attachment.name = node_name + "Attachment"
    attachment.bone_name = bone
    skeleton.add_child(attachment)
    var mesh := MeshInstance3D.new()
    mesh.name = node_name
    var box := BoxMesh.new()
    box.size = size
    mesh.mesh = box
    mesh.position = offset
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.metallic = 0.48
    material.roughness = 0.42
    mesh.material_override = material
    attachment.add_child(mesh)

static func _attach_sphere(skeleton: Skeleton3D, bone: String, node_name: String, offset: Vector3, radius: float, color: Color) -> void:
    if skeleton.find_bone(bone) < 0:
        return
    var attachment := BoneAttachment3D.new()
    attachment.name = node_name + "Attachment"
    attachment.bone_name = bone
    skeleton.add_child(attachment)
    var mesh := MeshInstance3D.new()
    mesh.name = node_name
    var sphere := SphereMesh.new()
    sphere.radius = radius
    sphere.height = radius * 2.0
    mesh.mesh = sphere
    mesh.position = offset
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.emission_enabled = true
    material.emission = color * 0.35
    material.roughness = 0.28
    mesh.material_override = material
    attachment.add_child(mesh)
static func _attach_spike(skeleton: Skeleton3D, bone: String, node_name: String, offset: Vector3, color: Color) -> void:
    if skeleton.find_bone(bone) < 0:
        return
    var attachment := BoneAttachment3D.new()
    attachment.name = node_name + "Attachment"
    attachment.bone_name = bone
    skeleton.add_child(attachment)
    var mesh := MeshInstance3D.new()
    mesh.name = node_name
    var capsule := CapsuleMesh.new()
    capsule.radius = 0.045
    capsule.height = 0.32
    mesh.mesh = capsule
    mesh.position = offset
    mesh.rotation.z = -0.55 if offset.x < 0.0 else 0.55
    var material := StandardMaterial3D.new()
    material.albedo_color = color
    material.roughness = 0.78
    mesh.material_override = material
    attachment.add_child(mesh)