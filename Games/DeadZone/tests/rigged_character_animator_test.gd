extends SceneTree

const RIGGED_ANIMATOR = preload("res://scripts/rigged_character_animator.gd")
const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")

func _initialize() -> void:
    call_deferred("_run_tests")

func _run_tests() -> void:
    var packed := load("res://assets/third_party/kinemiq_cc0/KinemIQ_Mannequin.glb") as PackedScene
    assert(packed != null, "Rigged mannequin must be importable")
    var model := packed.instantiate()
    root.add_child(model)
    var player := _find_animation_player(model)
    var skeleton := _find_skeleton(model)
    assert(player != null and skeleton != null, "Rigged model must expose player and skeleton")

    var hero := RIGGED_ANIMATOR.new()
    root.add_child(hero)
    var hero_result: Dictionary = hero.configure(player, skeleton, false)
    assert(hero_result.success and hero_result.loaded == 35, "Hero animator must install all source clips")
    assert(hero.get_capabilities().actions.attack == "Punch_jab_left_2")
    var hero_completed_actions: Array[String] = []
    hero.action_finished.connect(func(action: String): hero_completed_actions.append(action))
    assert(hero.play_action("attack"), "Hero melee attack must be supported")
    assert(player.current_animation == "Punch_jab_left_2")
    assert(not hero.play_action("fire"), "Do not fake unsupported gunfire animation")
    assert(not hero.play_action("reload"), "Do not fake unsupported reload animation")
    assert(hero.set_traversal_pose("climb"), "Climb animation must be supported")
    player.advance(player.get_animation("Punch_jab_left_2").length + 0.1)
    assert(player.current_animation == "Move_climb_up_1_m")
    assert(hero_completed_actions == ["attack"], "Rigged action completion must be emitted to lifecycle listeners")
    assert(not hero.set_traversal_pose("swim"), "Swimming must be rejected until a real swim clip exists")
    hero.set_traversal_pose("ground")
    hero.set_moving(true)
    assert(player.current_animation == "Walk_forwards")

    var infected_model := packed.instantiate()
    root.add_child(infected_model)
    var infected_player := _find_animation_player(infected_model)
    var infected_skeleton := _find_skeleton(infected_model)
    var infected := RIGGED_ANIMATOR.new()
    root.add_child(infected)
    var infected_result: Dictionary = infected.configure(infected_player, infected_skeleton, true)
    assert(infected_result.success)
    var attack_variants := {
        "heavy_slam":"Punch_hook_right_2",
        "pursuit_lunge":"Punch_cross_right_2",
        "alpha_strike":"Sword_slash",
        "ambush_swipe":"Punch_jab_left_2"
    }
    for variant in attack_variants:
        assert(infected.play_attack_variant(variant), "Rigged infected attack variant must be supported: " + variant)
        assert(infected_player.current_animation == attack_variants[variant], "Attack variant must play its mapped clip: " + variant)
        infected._on_animation_finished(infected_player.current_animation)
    assert(infected.play_hit_reaction(8.0), "Light infected hit must have a dedicated reaction")
    assert(infected_player.current_animation == "Hit_to_the_chest", "Light hit must use chest impact clip")
    infected._on_animation_finished(infected_player.current_animation)
    assert(infected.play_hit_reaction(22.0), "Heavy infected hit must have a dedicated reaction")
    assert(infected_player.current_animation == "Hit_knockback", "Heavy hit must use knockback clip")
    infected._on_animation_finished(infected_player.current_animation)
    assert(infected.play_action("attack"), "Infected scratch must be supported")
    assert(infected_player.current_animation == "Strike_zombie_scratch")
    infected.set_moving(true)
    assert(infected_player.current_animation == "Strike_zombie_scratch", "Movement must not interrupt active attack")

    print("LEGACY_STAGE_BEGIN")
    var legacy_model := packed.instantiate()
    root.add_child(legacy_model)
    var legacy_player := _find_animation_player(legacy_model)
    var legacy_skeleton := _find_skeleton(legacy_model)
    var legacy_animator := Node.new()
    legacy_animator.name = "Animator"
    legacy_animator.set_script(load("res://scripts/character_animator.gd"))
    legacy_model.add_child(legacy_animator)
    print("LEGACY_STAGE_CONFIGURE")
    var legacy_result: Dictionary = legacy_animator.call("configure_rigged", legacy_player, legacy_skeleton, false)
    print("LEGACY_CONFIGURED ", legacy_result)
    assert(legacy_result.success, "Existing Animator node must accept rigged backend")
    var legacy_completed_actions: Array[String] = []
    legacy_animator.action_finished.connect(func(action: String): legacy_completed_actions.append(action))
    print("LEGACY_STAGE_ACTION")
    legacy_animator.call("play_action", "attack")
    assert(legacy_player.current_animation == "Punch_jab_left_2", "Existing gameplay method must delegate to rigged backend")
    legacy_animator.call("set_moving", true)
    assert(legacy_player.current_animation == "Punch_jab_left_2", "Legacy movement call must not interrupt attack")
    var legacy_controller: Node = legacy_animator.get("rigged_controller")
    legacy_controller.call("_on_animation_finished", "Punch_jab_left_2")
    assert(legacy_completed_actions == ["attack"], "Legacy Animator must forward rigged action completion")
    legacy_animator.call("set_traversal_pose", "climb")
    assert(legacy_player.current_animation == "Move_climb_up_1_m", "Legacy traversal method must delegate to rigged backend")

    print("LEGACY_STAGE_PROCEDURAL")
    var production_model := CHARACTER_FACTORY.build_hero_model("iron_warden")
    root.add_child(production_model)
    var production_animator: Node = production_model.get_node("Animator")
    assert(production_animator.get("rigged_controller") != null, "Production roster must use the rigged asset backend")
    var fallback_data: Dictionary = CHARACTER_FACTORY.hero(0)
    var fallback_model: Node3D = CHARACTER_FACTORY._build_humanoid(fallback_data, false)
    root.add_child(fallback_model)
    var fallback_animator: Node = fallback_model.get_node("Animator")
    assert(fallback_animator.get("rigged_controller") == null, "Procedural fallback must remain available when asset loading fails")
    fallback_animator.call("set_moving", true)
    fallback_animator.call("play_action", "attack")
    print("LEGACY_ANIMATOR_COMPATIBILITY: PASS | production_rigged=default | procedural_fallback=preserved")
    print("RIGGED_CHARACTER_ANIMATOR_TEST: PASS | hero=PASS | infected=PASS | actions=validated | unsupported=explicitly_rejected")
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