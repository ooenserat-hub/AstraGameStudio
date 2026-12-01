extends SceneTree

const FACTORY = preload("res://scripts/character_factory.gd")
const UAL2_LIBRARY = preload("res://assets/third_party/quaternius_universal_base/UAL2_AnimationLibrary.tres")

func _initialize() -> void:
    call_deferred("_run_tests")

func _run_tests() -> void:
    var hero_variants: Dictionary = {}
    for index in range(8):
        var data: Dictionary = FACTORY.hero(index)
        var model := FACTORY.build_hero_model(String(data.id))
        assert(model != null, "Hero asset must load: " + String(data.id))
        root.add_child(model)
        await process_frame
        assert(model.get_meta("asset_source") == "Quaternius Universal Base Characters - Standard")
        assert(model.get_meta("asset_license") == "CC0-1.0")
        assert(model.get_meta("animation_count") == 86, "Hero must receive all 43 UAL1 and 43 UAL2 clips")
        assert(model.get_meta("mapped_animation_tracks") == 4645, "All UAL1 and UAL2 transform tracks must map to the rig")
        assert(model.get_meta("one_shot_animation_count") == 7, "Per-character one-shot animation isolation must be complete")
        var skeleton := model.find_child("Skeleton3D", true, false) as Skeleton3D
        var animation_player := model.get_node("AnimationPlayer") as AnimationPlayer
        var animator := model.get_node("Animator")
        assert(skeleton != null and skeleton.get_bone_count() == 65, "Hero skeleton contract must be 65 bones")
        assert(animation_player != null and animation_player.has_animation("Idle_Loop"))
        assert(animator.get("rigged_controller") != null)
        assert(animator.get("rigged_controller").get("profile") == "quaternius")
        hero_variants[String(model.get_meta("visual_variant"))] = true
        animator.set_moving(true)
        assert(String(animation_player.current_animation) == "Jog_Fwd_Loop", "Hero locomotion must switch to jog")
        var controller: Node = animator.get("rigged_controller")
        var shared_climb: Animation = UAL2_LIBRARY.get_animation("ClimbUp_1m")
        var shared_loop_mode := shared_climb.loop_mode
        assert(controller.set_traversal_pose("climb"), "Hero rig must expose the authored climb action")
        assert(String(animation_player.current_animation) == "once/ClimbUp_1m", "Climb must use an isolated one-shot UAL2 clip")
        assert(animation_player.get_animation("once/ClimbUp_1m").loop_mode == Animation.LOOP_NONE)
        assert(shared_climb.loop_mode == shared_loop_mode, "One-shot playback must not mutate shared animation resources")
        animation_player.advance(0.8)
        assert(controller.get("traversal_pose") == "ground", "Climb must finish and return to locomotion")
        assert(String(animation_player.current_animation) == "Jog_Fwd_Loop", "Completed climb must resume the current locomotion state")
        animator.play_action("fire")
        assert(String(animation_player.current_animation) == "once/Pistol_Shoot", "Hero fire must use an isolated firearm animation")
        animator.play_action("reload")
        assert(String(animation_player.current_animation) == "once/Pistol_Reload", "Hero reload must use an isolated reload animation")
        assert(animator.get_action_duration("death") >= 2.3, "Hero death timing must reflect the authored clip")
        model.queue_free()
        await process_frame
    assert(hero_variants.size() == 2, "Hero roster must include male and female visual bases")

    var infected_variants: Dictionary = {}
    for index in range(8):
        var data: Dictionary = FACTORY.enemy(index)
        var model := FACTORY.build_enemy_model(String(data.id))
        assert(model != null, "Infected asset must load: " + String(data.id))
        root.add_child(model)
        await process_frame
        assert(model.get_meta("is_infected") == true)
        assert(model.get_meta("animation_count") == 86)
        assert(model.get_meta("mapped_animation_tracks") == 4645)
        assert(model.get_meta("one_shot_animation_count") == 7)
        var skeleton := model.find_child("Skeleton3D", true, false) as Skeleton3D
        var animation_player := model.get_node("AnimationPlayer") as AnimationPlayer
        var animator := model.get_node("Animator")
        assert(skeleton != null and skeleton.get_bone_count() == 65)
        assert(animator.get("rigged_controller").get("profile") == "quaternius")
        infected_variants[String(model.get_meta("visual_variant"))] = true
        animator.set_moving(true)
        assert(String(animation_player.current_animation) == "ual2/Zombie_Walk_Fwd_Loop", "Infected must use the zombie walk cycle")
        animator.play_action("attack")
        assert(String(animation_player.current_animation) == "once/Zombie_Scratch", "Infected attack must use the dedicated zombie scratch animation")
        assert(not animator.play_action("fire"), "Infected must not expose firearm actions")
        assert(animator.get_action_duration("death") >= 2.3, "Infected death timing must reflect the authored clip")
        model.queue_free()
        await process_frame
    assert(infected_variants.size() == 2, "Infected roster must include male and female visual bases")

    var infected_script := load("res://scripts/infected.gd") as Script
    assert(infected_script != null, "Infected gameplay script must compile")
    var death_actor := CharacterBody3D.new()
    death_actor.set_script(infected_script)
    root.add_child(death_actor)
    await process_frame
    var death_animator: Node = death_actor.get("animator")
    var hitboxes := death_actor.find_children("*", "CollisionShape3D", true, false)
    assert(death_animator != null and not hitboxes.is_empty(), "Runtime infected actor must construct combat and collision components")
    death_actor.set("health", 1)
    death_actor.call("take_damage", 1)
    assert(death_actor.get("dead") == true)
    assert(death_actor.collision_layer == 0 and death_actor.collision_mask == 0)
    await physics_frame
    assert((hitboxes[0] as CollisionShape3D).disabled)
    assert(String(death_animator.get("rigged_controller").animation_player.current_animation) == "once/Death01")
    var death_wait := Timer.new()
    death_wait.one_shot = true
    death_wait.wait_time = 3.0
    root.add_child(death_wait)
    death_wait.start()
    await death_wait.timeout
    assert(not is_instance_valid(death_actor), "Runtime infected corpse must be removed after its authored death clip")
    death_wait.queue_free()

    print("CHARACTER_ASSET_ADAPTER_TEST: PASS | heroes=8 | infected=8 | skeleton=65 | animations=86 | zombie_scratch=PASS | climb=PASS | firearm_actions=PASS | death_lifecycle=PASS")
    quit(0)