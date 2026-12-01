extends SceneTree

const INFECTED_SCRIPT = preload("res://scripts/infected.gd")

func _initialize() -> void:
    call_deferred("_run_tests")

func _run_tests() -> void:
    get_root().get_tree().create_timer(6.0).timeout.connect(func(): quit(2))
    var infected := CharacterBody3D.new()
    infected.set_script(INFECTED_SCRIPT)
    root.add_child(infected)
    await process_frame
    var animator: Node = infected.get("animator")
    var collision_nodes := infected.find_children("*", "CollisionShape3D", true, false)
    var collision := collision_nodes[0] as CollisionShape3D if not collision_nodes.is_empty() else null
    assert(animator != null, "Infected must construct its animator")
    assert(collision != null, "Infected must construct a collision shape")
    infected.set("health", 1)
    infected.call("take_damage", 1)
    assert(infected.get("dead") == true, "Lethal damage must enter the dead state")
    assert(not infected.is_in_group("infected"), "Dead infected must leave the combat target group")
    assert(infected.collision_layer == 0 and infected.collision_mask == 0, "Dead infected must stop participating in physics")
    await physics_frame
    assert(collision.disabled, "Dead infected hitbox must be disabled")
    assert(animator.get("action_name") == "death", "Death animation must be requested")
    assert(is_instance_valid(infected), "Corpse must remain present while the death animation plays")
    await create_timer(1.0).timeout
    assert(not is_instance_valid(infected), "Procedural death animation completion must clean up the corpse")
    print("INFECTED_DEATH_LIFECYCLE_TEST: PASS | combat_removed=PASS | collision_disabled=PASS | animation_visible=PASS | cleanup=PASS")
    quit()
