extends RefCounted
class_name AfterfallAnimationRetargeter

const CLIP_SCENES := [
    preload("res://assets/third_party/kinemiq_cc0/GLB/Action_dance.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Action_interact.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Action_pick_up_from_a_table.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Action_sit_down.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Action_stand_up_from_sitting.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Block_with_the_sword.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Death_fall_backwards.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Dodge_roll.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Hit_knockback.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Hit_to_the_chest.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Hit_to_the_head.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_arms_folded_waiting.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_crouching.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_relaxed.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_sitting.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_talking.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_with_a_sword.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Idle_zombie.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Jump_in_the_air.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Jump_landing.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Jump_take_off.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Move_climb_up_1_m.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Move_get_up_from_the_ground.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Punch_cross_right_2.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Punch_hook_right_2.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Punch_jab_left_2.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Run_jog_forwards.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Run_sprint.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Strike_zombie_scratch.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Sword_slash.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Walk_carrying.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Walk_crouched_forwards.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Walk_formal.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Walk_forwards.glb"),
    preload("res://assets/third_party/kinemiq_cc0/GLB/Walk_zombie_forwards.glb"),
]

static func install_all_clips(target_player: AnimationPlayer, target_skeleton: Skeleton3D) -> Dictionary:
    if not is_instance_valid(target_player) or not is_instance_valid(target_skeleton):
        return {"success": false, "loaded": 0, "mapped_tracks": 0, "failures": ["Target AnimationPlayer or Skeleton3D is invalid"]}

    var target_prefix := _target_track_prefix(target_player)
    if target_prefix.is_empty():
        return {"success": false, "loaded": 0, "mapped_tracks": 0, "failures": ["Could not resolve target Skeleton3D animation track prefix"]}

    var library := target_player.get_animation_library("")
    if library == null:
        return {"success": false, "loaded": 0, "mapped_tracks": 0, "failures": ["Target AnimationPlayer has no default AnimationLibrary"]}

    var loaded := 0
    var mapped_tracks := 0
    var failures: Array[String] = []
    for packed_resource in CLIP_SCENES:
        var packed := packed_resource as PackedScene
        if packed == null:
            failures.append("A preloaded CC0 clip resource is not a PackedScene")
            continue
        var clip_path := packed.resource_path
        var file_name := clip_path.get_file()
        if packed == null:
            failures.append(file_name + ": resource is not a PackedScene")
            continue

        var clip_root := packed.instantiate()
        var source_player := _find_animation_player(clip_root)
        if source_player == null or source_player.get_animation_list().is_empty():
            failures.append(file_name + ": AnimationPlayer or clip is missing")
            clip_root.free()
            continue

        var source_clip_name: StringName = source_player.get_animation_list()[0]
        var source_animation := source_player.get_animation(source_clip_name)
        if source_animation == null:
            failures.append(file_name + ": animation resource is missing")
            clip_root.free()
            continue

        var retargeted := source_animation.duplicate(true) as Animation
        var mapping := _retarget_tracks(retargeted, target_skeleton, target_prefix)
        if not mapping.success:
            failures.append(file_name + ": " + str(mapping.failures))
            clip_root.free()
            continue

        var clip_name := file_name.get_basename()
        if library.has_animation(clip_name):
            library.remove_animation(clip_name)
        var add_error := library.add_animation(clip_name, retargeted)
        if add_error != OK:
            failures.append(file_name + ": AnimationLibrary error " + str(add_error))
        else:
            loaded += 1
            mapped_tracks += int(mapping.mapped_tracks)
        clip_root.free()

    return {
        "success": failures.is_empty(),
        "loaded": loaded,
        "mapped_tracks": mapped_tracks,
        "failures": failures,
        "target_prefix": target_prefix
    }

static func _retarget_tracks(animation: Animation, skeleton: Skeleton3D, target_prefix: String) -> Dictionary:
    var mapped := 0
    var failures: Array[String] = []
    for track_index in range(animation.get_track_count()):
        var track_type := animation.track_get_type(track_index)
        var source_path := String(animation.track_get_path(track_index))
        var bone_name := source_path.get_file()
        if track_type < Animation.TYPE_POSITION_3D or track_type > Animation.TYPE_SCALE_3D:
            failures.append("Unsupported track type " + str(track_type) + " at " + source_path)
            continue
        if skeleton.find_bone(bone_name) < 0:
            failures.append("No target bone '" + bone_name + "' for " + source_path)
            continue
        animation.track_set_path(track_index, NodePath(target_prefix + bone_name))
        mapped += 1

    return {"success": failures.is_empty() and mapped == animation.get_track_count(), "mapped_tracks": mapped, "failures": failures}

static func _target_track_prefix(animation_player: AnimationPlayer) -> String:
    for animation_name in animation_player.get_animation_list():
        var animation := animation_player.get_animation(animation_name)
        if animation == null:
            continue
        for track_index in range(animation.get_track_count()):
            var path := String(animation.track_get_path(track_index))
            var separator := path.find(":")
            if separator >= 0:
                return path.substr(0, separator + 1)
    return ""

static func _find_animation_player(node: Node) -> AnimationPlayer:
    if node is AnimationPlayer:
        return node as AnimationPlayer
    for child in node.get_children():
        var found := _find_animation_player(child)
        if found != null:
            return found
    return null