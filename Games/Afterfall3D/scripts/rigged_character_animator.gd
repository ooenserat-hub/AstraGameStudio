extends Node
class_name AfterfallRiggedCharacterAnimator

signal action_finished(action: String)

const RETARGETER := preload("res://scripts/rigged_animation_retargeter.gd")

var animation_player: AnimationPlayer
var skeleton: Skeleton3D
var infected := false
var moving := false
var traversal_pose := "ground"
var action_active := false
var last_rejection := ""
var active_action := ""

const LOCOMOTION := {
    "hero_idle": "Idle_relaxed",
    "hero_walk": "Walk_forwards",
    "infected_idle": "Idle_zombie",
    "infected_walk": "Walk_zombie_forwards"
}

const TRAVERSAL_CLIPS := {
    "climb": "Move_climb_up_1_m"
}

const HERO_ACTIONS := {
    "attack": "Punch_jab_left_2",
    "hurt": "Hit_knockback",
    "death": "Death_fall_backwards"
}

const INFECTED_ACTIONS := {
    "attack": "Strike_zombie_scratch",
    "hurt": "Hit_knockback",
    "death": "Death_fall_backwards"
}

func configure(player: AnimationPlayer, target_skeleton: Skeleton3D, is_infected: bool = false) -> Dictionary:
    animation_player = player
    skeleton = target_skeleton
    infected = is_infected
    if not is_instance_valid(animation_player) or not is_instance_valid(skeleton):
        return {"success": false, "reason": "missing_animation_player_or_skeleton"}
    if not animation_player.animation_finished.is_connected(_on_animation_finished):
        animation_player.animation_finished.connect(_on_animation_finished)
    var result := RETARGETER.install_all_clips(animation_player, skeleton)
    if not result.success:
        last_rejection = "clip_install_failed"
        return result
    _play_locomotion()
    return result

func set_moving(value: bool) -> void:
    moving = value
    if not action_active and traversal_pose == "ground":
        _play_locomotion()

func set_traversal_pose(pose: String) -> bool:
    if pose == "ground":
        traversal_pose = pose
        if not action_active:
            _play_locomotion()
        return true
    if not TRAVERSAL_CLIPS.has(pose):
        last_rejection = "unsupported_traversal:" + pose
        return false
    traversal_pose = pose
    if not action_active:
        _play_clip(String(TRAVERSAL_CLIPS[pose]), true)
    return true

func play_action(action: String) -> bool:
    var actions: Dictionary = INFECTED_ACTIONS if infected else HERO_ACTIONS
    if not actions.has(action):
        last_rejection = "unsupported_action:" + action
        return false
    var clip := String(actions[action])
    if not _has_clip(clip):
        last_rejection = "missing_action_clip:" + clip
        return false
    action_active = true
    active_action = action
    _play_clip(clip, false)
    return true

func get_capabilities() -> Dictionary:
    var actions: Dictionary = INFECTED_ACTIONS if infected else HERO_ACTIONS
    return {
        "locomotion": [LOCOMOTION.infected_idle, LOCOMOTION.infected_walk] if infected else [LOCOMOTION.hero_idle, LOCOMOTION.hero_walk],
        "actions": actions.duplicate(),
        "traversal": TRAVERSAL_CLIPS.keys(),
        "unsupported_actions": ["fire", "reload"],
        "unsupported_traversal": ["rappel", "zipline", "parachute", "swim", "dive"]
    }

func _play_locomotion() -> void:
    if not is_instance_valid(animation_player):
        return
    var key := "infected_walk" if infected and moving else "infected_idle" if infected else "hero_walk" if moving else "hero_idle"
    _play_clip(String(LOCOMOTION[key]), true)

func _play_clip(clip: String, loop: bool) -> void:
    if not _has_clip(clip):
        last_rejection = "missing_clip:" + clip
        return
    var current := String(animation_player.current_animation)
    if current == clip and animation_player.is_playing():
        return
    var animation := animation_player.get_animation(clip)
    if animation != null:
        animation.loop_mode = Animation.LOOP_LINEAR if loop else Animation.LOOP_NONE
    animation_player.play(clip, 0.18)

func _has_clip(clip: String) -> bool:
    return is_instance_valid(animation_player) and animation_player.has_animation(clip)

func _on_animation_finished(_clip_name: StringName) -> void:
    if action_active:
        action_active = false
        var completed_action := active_action
        active_action = ""
        action_finished.emit(completed_action)
        if traversal_pose != "ground" and TRAVERSAL_CLIPS.has(traversal_pose):
            _play_clip(String(TRAVERSAL_CLIPS[traversal_pose]), true)
        else:
            _play_locomotion()
