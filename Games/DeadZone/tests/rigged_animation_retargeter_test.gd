extends SceneTree

const RETARGETER = preload("res://scripts/rigged_animation_retargeter.gd")

func _initialize() -> void:
    call_deferred("_run_tests")

func _run_tests() -> void:
    var model_scene := load("res://assets/third_party/kinemiq_cc0/KinemIQ_Mannequin.glb") as PackedScene
    assert(model_scene != null, "CC0 mannequin scene must load")
    var model := model_scene.instantiate()
    root.add_child(model)

    var player := _find_animation_player(model)
    var skeleton := _find_skeleton(model)
    assert(player != null, "Mannequin must expose an AnimationPlayer")
    assert(skeleton != null, "Mannequin must expose a Skeleton3D")
    assert(skeleton.get_bone_count() == 66, "Expected 66 humanoid bones")

    var result := RETARGETER.install_all_clips(player, skeleton)
    assert(result.success, "Every CC0 clip must retarget: " + str(result.failures))
    assert(result.loaded == 35, "Expected 35 installed clips, got " + str(result.loaded))
    assert(result.mapped_tracks == 1769, "Expected 1769 mapped tracks, got " + str(result.mapped_tracks))
    assert(player.get_animation_list().size() == 36, "Expected 35 new clips plus mannequin base clip")

    var pelvis_index := skeleton.find_bone("pelvis")
    var before := skeleton.get_bone_pose_rotation(pelvis_index)
    player.play("Walk_forwards")
    player.advance(0.18)
    var after := skeleton.get_bone_pose_rotation(pelvis_index)
    assert(not before.is_equal_approx(after), "Retargeted walk must animate the mannequin pelvis")

    var second_install := RETARGETER.install_all_clips(player, skeleton)
    assert(second_install.success and second_install.loaded == 35, "Repeated installation must remain idempotent")
    assert(player.get_animation_list().size() == 36, "Repeated install must not duplicate animation names")

    print("RIGGED_ANIMATION_RETARGETER_TEST: PASS | bones=66 | clips=35 | mapped_tracks=1769 | playback=PASS | repeat_install=PASS")
    quit()

func _find_animation_player(node: Node) -> AnimationPlayer:
    if node is AnimationPlayer:
        return node as AnimationPlayer
    for child in node.get_children():
        var found := _find_animation_player(child)
        if found != null:
            return found
    return null

func _find_skeleton(node: Node) -> Skeleton3D:
    if node is Skeleton3D:
        return node as Skeleton3D
    for child in node.get_children():
        var found := _find_skeleton(child)
        if found != null:
            return found
    return null