extends SceneTree

const INFECTED_SCRIPT = preload("res://scripts/infected.gd")

func _initialize() -> void:
    call_deferred("_run_tests")

func _run_tests() -> void:
    var watchdog := Timer.new()
    watchdog.one_shot = true
    watchdog.wait_time = 6.0
    root.add_child(watchdog)
    watchdog.timeout.connect(func(): printerr("INFECTED_DEATH_LIFECYCLE_TEST: TIMEOUT"); quit(2))
    watchdog.start()

    var infected := CharacterBody3D.new()
    infected.set_script(INFECTED_SCRIPT)
    root.add_child(infected)
    await process_frame

    var animator: Node = infected.get("animator")
    var collision_nodes := infected.find_children("*", "CollisionShape3D", true, false)
    var collision := collision_nodes[0] as CollisionShape3D if not collision_nodes.is_empty() else null
    assert(animator != null, "Infected must construct its animator")
    assert(collision != null, "Infected must construct a collision shape")

    var completed_actions: Array[String] = []
    animator.action_finished.connect(func(action: String): completed_actions.append(action))
    var death_duration := float(animator.get_action_duration("death"))
    assert(death_duration >= 2.3, "Death lifecycle must use the authored death animation duration")
    infected.set("health", 1)
    infected.call("take_damage", 1)
    assert(infected.get("dead") == true, "Lethal damage must enter the dead state")
    assert(not infected.is_in_group("infected"), "Dead infected must leave the combat target group")
    assert(infected.collision_layer == 0 and infected.collision_mask == 0, "Dead infected must stop participating in physics")
    await physics_frame
    assert(collision.disabled, "Dead infected hitbox must be disabled")
    assert(animator.get("rigged_controller") != null, "Production infected must use the rigged animation backend")
    assert(animator.get("rigged_controller").get("active_action") == "death", "Death animation must be requested")
    assert(String(animator.get("rigged_controller").animation_player.current_animation) == "once/Death01", "The authored death clip must be active")
    assert(is_instance_valid(infected), "Corpse must remain present while the death animation plays")

    var pre_completion_timer := Timer.new()
    pre_completion_timer.one_shot = true
    pre_completion_timer.wait_time = death_duration - 0.15
    root.add_child(pre_completion_timer)
    pre_completion_timer.start()
    await pre_completion_timer.timeout
    assert(is_instance_valid(infected), "Corpse must remain until the authored death clip is almost complete")
    assert(String(animator.get("rigged_controller").animation_player.current_animation) == "once/Death01", "Death clip must not be cut off by the cleanup watchdog")

    var completion_timer := Timer.new()
    completion_timer.one_shot = true
    completion_timer.wait_time = 0.25
    root.add_child(completion_timer)
    completion_timer.start()
    await completion_timer.timeout
    assert(not is_instance_valid(infected), "Corpse must be removed after the authored death clip completes")
    assert(completed_actions.has("death"), "The authored death animation must emit its completion signal")
    watchdog.stop()
    watchdog.queue_free()
    pre_completion_timer.queue_free()
    completion_timer.queue_free()
    print("INFECTED_DEATH_LIFECYCLE_TEST: PASS | combat_removed=PASS | collision_disabled=PASS | Death01_completed=PASS | cleanup=PASS")
    quit(0)
