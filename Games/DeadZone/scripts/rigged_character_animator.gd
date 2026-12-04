extends Node
class_name DeadZoneRiggedCharacterAnimator

signal action_finished(action: String)

const RETARGETER := preload("res://scripts/rigged_animation_retargeter.gd")
const LOCOMOTION := {"hero_idle":"Idle_relaxed","hero_walk":"Walk_forwards","infected_idle":"Idle_zombie","infected_walk":"Walk_zombie_forwards"}
const TRAVERSAL_CLIPS := {"climb":"Move_climb_up_1_m"}
const HERO_ACTIONS := {"attack":"Punch_jab_left_2","hurt":"Hit_knockback","death":"Death_fall_backwards"}
const INFECTED_ACTIONS := {"attack":"Strike_zombie_scratch","hurt":"Hit_knockback","death":"Death_fall_backwards","dodge":"Dodge_roll","get_up":"Move_get_up_from_the_ground"}
const INFECTED_ATTACK_VARIANTS := {"scratch":"Strike_zombie_scratch","heavy_slam":"Punch_hook_right_2","pursuit_lunge":"Punch_cross_right_2","alpha_strike":"Sword_slash","ambush_swipe":"Punch_jab_left_2"}
const KINEMIQ_LOCOMOTION := {"hero_idle":"Idle_relaxed","hero_walk":"Walk_forwards","infected_idle":"Idle_zombie","infected_walk":"Walk_zombie_forwards","infected_sprint":"Run_sprint"}

const QUATERNIUS_LOCOMOTION := {"hero_idle":"Idle_Loop","hero_walk":"Jog_Fwd_Loop","infected_idle":"ual2/Zombie_Idle_Loop","infected_walk":"ual2/Zombie_Walk_Fwd_Loop"}
const QUATERNIUS_TRAVERSAL_CLIPS := {"climb":"ual2/ClimbUp_1m","swim":"Swim_Fwd_Loop","dive":"Swim_Fwd_Loop","slide":"ual2/Slide_Loop"}
const QUATERNIUS_HERO_ACTIONS := {"attack":"Punch_Jab","fire":"Pistol_Shoot","reload":"Pistol_Reload","hurt":"ual2/Hit_Knockback","death":"Death01"}
const QUATERNIUS_INFECTED_ACTIONS := {"attack":"ual2/Zombie_Scratch","hurt":"ual2/Hit_Knockback","death":"Death01"}
const QUATERNIUS_ONE_SHOT_CLIPS := [
    "Punch_Jab",
    "Pistol_Shoot",
    "Pistol_Reload",
    "Death01",
    "ual2/Zombie_Scratch",
    "ual2/Hit_Knockback",
    "ual2/ClimbUp_1m"
]

var animation_player: AnimationPlayer
var skeleton: Skeleton3D
var infected := false
var moving := false
var sprinting := false
var traversal_pose := "ground"
var action_active := false
var active_action := ""
var last_rejection := ""
var profile := "kinemiq"

func configure(player: AnimationPlayer, target_skeleton: Skeleton3D, is_infected: bool = false) -> Dictionary:
    animation_player = player
    skeleton = target_skeleton
    infected = is_infected
    profile = "kinemiq"
    if not is_instance_valid(animation_player) or not is_instance_valid(skeleton):
        return {"success": false, "reason": "missing_animation_player_or_skeleton"}
    if not animation_player.animation_finished.is_connected(_on_animation_finished):
        animation_player.animation_finished.connect(_on_animation_finished)
    var result := RETARGETER.install_all_clips(animation_player, skeleton)
    if not result.success:
        last_rejection = "clip_install_failed"
        return result
    result["profile"] = profile
    result["skeleton_bones"] = skeleton.get_bone_count()
    _play_locomotion()
    return result

func configure_with_library(player: AnimationPlayer, target_skeleton: Skeleton3D, is_infected: bool, library: AnimationLibrary, supplemental_library: AnimationLibrary = null) -> Dictionary:
    if not is_instance_valid(player) or not is_instance_valid(target_skeleton) or library == null or supplemental_library == null:
        return {"success": false, "reason": "missing_player_skeleton_or_animation_libraries"}
    animation_player = player
    skeleton = target_skeleton
    infected = is_infected
    profile = "quaternius"
    for library_name in ["", "ual2", "once"]:
        if animation_player.has_animation_library(library_name):
            animation_player.remove_animation_library(library_name)
    var primary_error := animation_player.add_animation_library("", library)
    var supplemental_error := animation_player.add_animation_library("ual2", supplemental_library)
    if primary_error != OK or supplemental_error != OK:
        _remove_quaternius_libraries()
        profile = "kinemiq"
        return {"success": false, "reason": "animation_library_attach_failed", "primary_error": primary_error, "supplemental_error": supplemental_error}

    var required := [
        "Idle_Loop", "Jog_Fwd_Loop", "Walk_Loop", "Death01", "Punch_Jab", "Punch_Cross",
        "Hit_Chest", "Hit_Head", "Swim_Fwd_Loop", "Pistol_Shoot", "Pistol_Reload",
        "ual2/Zombie_Idle_Loop", "ual2/Zombie_Walk_Fwd_Loop", "ual2/Zombie_Scratch",
        "ual2/Hit_Knockback", "ual2/ClimbUp_1m", "ual2/Slide_Loop"
    ]
    var missing: Array[String] = []
    for clip in required:
        if not animation_player.has_animation(clip):
            missing.append(clip)
    if not missing.is_empty():
        _remove_quaternius_libraries()
        profile = "kinemiq"
        return {"success": false, "reason": "missing_required_clips", "missing": missing}

    var mapped_tracks := 0
    var failures: Array[String] = []
    var libraries: Array[AnimationLibrary] = [library, supplemental_library]
    for track_library in libraries:
        for clip_name in track_library.get_animation_list():
            var animation := track_library.get_animation(clip_name)
            if animation == null:
                failures.append("null_animation:" + String(clip_name))
                continue
            for track_index in range(animation.get_track_count()):
                var track_type := animation.track_get_type(track_index)
                if track_type < Animation.TYPE_POSITION_3D or track_type > Animation.TYPE_SCALE_3D:
                    continue
                var track_path := String(animation.track_get_path(track_index))
                var separator := track_path.find(":")
                if separator < 0:
                    failures.append("invalid_bone_track:" + track_path)
                    continue
                var bone_name := track_path.substr(separator + 1)
                if skeleton.find_bone(bone_name) < 0:
                    failures.append("missing_bone:" + bone_name + ":" + String(clip_name))
                else:
                    mapped_tracks += 1
    if not failures.is_empty():
        _remove_quaternius_libraries()
        profile = "kinemiq"
        return {"success": false, "reason": "skeleton_contract_mismatch", "failures": failures.slice(0, 20)}

    var one_shot_library := AnimationLibrary.new()
    for source_clip in QUATERNIUS_ONE_SHOT_CLIPS:
        if not animation_player.has_animation(source_clip):
            _remove_quaternius_libraries()
            profile = "kinemiq"
            return {"success": false, "reason": "missing_one_shot_source", "clip": source_clip}
        var source_animation := animation_player.get_animation(source_clip)
        var one_shot := source_animation.duplicate(true) as Animation
        one_shot.loop_mode = Animation.LOOP_NONE
        var alias: String = source_clip.get_slice("/", 1) if source_clip.contains("/") else source_clip
        var add_error := one_shot_library.add_animation(alias, one_shot)
        if add_error != OK:
            _remove_quaternius_libraries()
            profile = "kinemiq"
            return {"success": false, "reason": "one_shot_library_build_failed", "clip": source_clip, "error": add_error}
    var one_shot_error := animation_player.add_animation_library("once", one_shot_library)
    if one_shot_error != OK:
        _remove_quaternius_libraries()
        profile = "kinemiq"
        return {"success": false, "reason": "one_shot_library_attach_failed", "error": one_shot_error}

    if not animation_player.animation_finished.is_connected(_on_animation_finished):
        animation_player.animation_finished.connect(_on_animation_finished)
    action_active = false
    active_action = ""
    traversal_pose = "ground"
    _play_locomotion()
    return {
        "success": true,
        "profile": profile,
        "loaded": library.get_animation_list().size() + supplemental_library.get_animation_list().size(),
        "mapped_tracks": mapped_tracks,
        "skeleton_bones": skeleton.get_bone_count(),
        "one_shot_clips": one_shot_library.get_animation_list().size()
    }

func _remove_quaternius_libraries() -> void:
    if not is_instance_valid(animation_player):
        return
    for library_name in ["", "ual2", "once"]:
        if animation_player.has_animation_library(library_name):
            animation_player.remove_animation_library(library_name)

func set_moving(value: bool) -> void:
    moving = value
    if not action_active and traversal_pose == "ground":
        _play_locomotion()

func set_sprinting(value: bool) -> bool:
    if profile != "kinemiq" or not infected:
        return false
    sprinting = value
    if not action_active and traversal_pose == "ground":
        _play_locomotion()
    return true

func set_traversal_pose(pose: String) -> bool:
    var clips: Dictionary = QUATERNIUS_TRAVERSAL_CLIPS if profile == "quaternius" else TRAVERSAL_CLIPS
    if pose == "ground":
        traversal_pose = pose
        if not action_active:
            _play_locomotion()
        return true
    if not clips.has(pose):
        last_rejection = "unsupported_traversal:" + pose
        return false
    traversal_pose = pose
    if not action_active:
        var one_shot := pose == "climb"
        _play_clip(String(clips[pose]), not one_shot)
    return true

func play_action(action: String) -> bool:
    var actions: Dictionary
    if profile == "quaternius":
        actions = QUATERNIUS_INFECTED_ACTIONS if infected else QUATERNIUS_HERO_ACTIONS
    else:
        actions = INFECTED_ACTIONS if infected else HERO_ACTIONS
    if not actions.has(action):
        last_rejection = "unsupported_action:" + action
        return false
    var clip := String(actions[action])
    var resolved_clip := _resolve_clip(clip, false)
    if not _has_clip(resolved_clip):
        last_rejection = "missing_action_clip:" + resolved_clip
        return false
    action_active = true
    active_action = action
    _play_clip(clip, false)
    return true

func play_attack_variant(variant: String) -> bool:
    if not infected or profile != "kinemiq":
        last_rejection = "unsupported_attack_variant:" + variant
        return false
    if not INFECTED_ATTACK_VARIANTS.has(variant):
        last_rejection = "unsupported_attack_variant:" + variant
        return false
    var clip := String(INFECTED_ATTACK_VARIANTS[variant])
    if not _has_clip(clip):
        last_rejection = "missing_attack_variant_clip:" + clip
        return false
    action_active = true
    active_action = "attack"
    _play_clip(clip, false)
    return true

func play_hit_reaction(impact: float) -> bool:
    if not infected or profile != "kinemiq":
        return play_action("hurt")
    var clip := "Hit_knockback" if impact >= 16.0 else "Hit_to_the_chest"
    if not _has_clip(clip):
        return play_action("hurt")
    action_active = true
    active_action = "hurt"
    _play_clip(clip, false)
    return true

func get_action_duration(action: String) -> float:
    var actions: Dictionary
    if profile == "quaternius":
        actions = QUATERNIUS_INFECTED_ACTIONS if infected else QUATERNIUS_HERO_ACTIONS
    else:
        actions = INFECTED_ACTIONS if infected else HERO_ACTIONS
    if not actions.has(action):
        return 0.0
    var clip := _resolve_clip(String(actions[action]), false)
    if not _has_clip(clip):
        return 0.0
    return animation_player.get_animation(clip).length

func get_capabilities() -> Dictionary:
    var actions: Dictionary
    var traversal: Dictionary
    if profile == "quaternius":
        actions = QUATERNIUS_INFECTED_ACTIONS if infected else QUATERNIUS_HERO_ACTIONS
        traversal = QUATERNIUS_TRAVERSAL_CLIPS
    else:
        actions = INFECTED_ACTIONS if infected else HERO_ACTIONS
        traversal = TRAVERSAL_CLIPS
    var locomotion := QUATERNIUS_LOCOMOTION if profile == "quaternius" else KINEMIQ_LOCOMOTION
    var locomotion_clips: Array = [locomotion.infected_idle, locomotion.infected_walk] if infected else [locomotion.hero_idle, locomotion.hero_walk]
    if profile == "kinemiq" and infected:
        locomotion_clips.append(locomotion.infected_sprint)
    return {
        "locomotion": locomotion_clips,
        "actions": actions.duplicate(),
        "traversal": traversal.keys(),
        "unsupported_actions": ["fire","reload"] if profile == "kinemiq" or infected else [],
        "unsupported_traversal": ["rappel","zipline","parachute"] if profile == "quaternius" else ["rappel","zipline","parachute","swim","dive"]
    }

func _play_locomotion() -> void:
    if not is_instance_valid(animation_player):
        return
    var key := "infected_walk" if infected and moving else "infected_idle" if infected else "hero_walk" if moving else "hero_idle"
    var clips: Dictionary = QUATERNIUS_LOCOMOTION if profile == "quaternius" else KINEMIQ_LOCOMOTION
    if profile == "kinemiq" and infected and moving and sprinting:
        key = "infected_sprint"
    _play_clip(String(clips[key]), true)

func _resolve_clip(clip: String, loop: bool) -> String:
    if profile == "quaternius" and not loop:
        var alias: String = clip.get_slice("/", 1) if clip.contains("/") else clip
        if animation_player.has_animation("once/" + alias):
            return "once/" + alias
    return clip

func _play_clip(clip: String, loop: bool) -> void:
    if not is_instance_valid(animation_player):
        return
    var resolved_clip := _resolve_clip(clip, loop)
    if not _has_clip(resolved_clip):
        last_rejection = "missing_clip:" + resolved_clip
        return
    var current := String(animation_player.current_animation)
    if current == resolved_clip and animation_player.is_playing():
        return
    if profile != "quaternius":
        var animation := animation_player.get_animation(resolved_clip)
        if animation != null:
            animation.loop_mode = Animation.LOOP_LINEAR if loop else Animation.LOOP_NONE
    animation_player.play(resolved_clip, 0.12)

func _has_clip(clip: String) -> bool:
    return is_instance_valid(animation_player) and animation_player.has_animation(clip)

func _on_animation_finished(_clip_name: StringName) -> void:
    if action_active:
        action_active = false
        var completed_action := active_action
        active_action = ""
        action_finished.emit(completed_action)
        if completed_action == "death":
            return
        if traversal_pose == "climb":
            var traversal_clips: Dictionary = QUATERNIUS_TRAVERSAL_CLIPS if profile == "quaternius" else TRAVERSAL_CLIPS
            _play_clip(String(traversal_clips[traversal_pose]), false)
        elif traversal_pose != "ground":
            var traversal_clips: Dictionary = QUATERNIUS_TRAVERSAL_CLIPS if profile == "quaternius" else TRAVERSAL_CLIPS
            _play_clip(String(traversal_clips[traversal_pose]), true)
        else:
            _play_locomotion()
        return
    if traversal_pose == "climb":
        traversal_pose = "ground"
        _play_locomotion()