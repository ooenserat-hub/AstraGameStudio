extends SceneTree

const INFECTED_SCRIPT = preload("res://scripts/infected.gd")

func _initialize() -> void:
    call_deferred("_run_tests")

func _run_tests() -> void:
    var world := Node3D.new()
    root.add_child(world)
    var target := CharacterBody3D.new()
    target.position = Vector3(0.0, 0.0, -6.0)
    var target_shape := CollisionShape3D.new()
    var capsule := CapsuleShape3D.new()
    capsule.radius = 0.42
    capsule.height = 1.7
    target_shape.shape = capsule
    target_shape.position.y = 0.85
    target.add_child(target_shape)
    world.add_child(target)

    var infected := _make_infected(world, target, Vector3.ZERO)
    await physics_frame
    await physics_frame
    assert(infected.call("_can_see_target"), "Infected must detect a target inside its forward sight cone")

    var occluder := StaticBody3D.new()
    occluder.position = Vector3(0.0, 0.9, -3.0)
    var blocker_shape := CollisionShape3D.new()
    var blocker_box := BoxShape3D.new()
    blocker_box.size = Vector3(2.0, 2.0, 0.35)
    blocker_shape.shape = blocker_box
    occluder.add_child(blocker_shape)
    world.add_child(occluder)
    await physics_frame
    assert(not infected.call("_can_see_target"), "Solid cover must block infected line of sight")
    occluder.queue_free()
    await physics_frame

    target.position = Vector3(0.0, 0.0, 6.0)
    infected.rotation.y = 0.0
    assert(not infected.call("_can_see_target"), "Targets behind the infected must fall outside its sight cone")
    infected.set("target", null)
    infected.set("ai_state", "idle")
    assert(not infected.call("hear_noise", Vector3(30.0, 0.0, 0.0), 10.0), "Noise outside hearing radius must be ignored")
    assert(infected.call("hear_noise", Vector3(4.0, 0.0, 2.0), 10.0), "Nearby gunshot noise must be heard")
    assert(infected.get("ai_state") == "investigate", "Heard noise must transition idle infected into investigate")
    assert(infected.get("_last_known_target_position") == Vector3(4.0, 0.0, 2.0), "Investigation must use noise source as destination")
    assert(float(infected.get("_investigate_timer")) > 0.0, "Investigation must have a bounded search timer")

    target.position = Vector3.ZERO
    infected.set("target", target)
    infected.global_position = Vector3(0.0, 0.0, 10.0)
    var second := _make_infected(world, target, Vector3(2.0, 0.0, 10.0))
    var third := _make_infected(world, target, Vector3(-2.0, 0.0, 10.0))
    await physics_frame
    var flank_a: Vector3 = infected.call("_get_pack_flank_position")
    var flank_b: Vector3 = second.call("_get_pack_flank_position")
    var flank_c: Vector3 = third.call("_get_pack_flank_position")
    assert(flank_a.distance_to(flank_b) > 1.0, "Pack members must receive distinct flank positions")
    assert(flank_a.distance_to(flank_c) > 1.0, "Pack members must not stack on the same flank")
    assert(flank_b.distance_to(flank_c) > 1.0, "Third infected must receive its own encirclement slot")
    assert(absf(flank_a.distance_to(target.global_position) - 2.25) < 0.1, "Standard infected must maintain the configured pack radius")

    print("DEAD_ZONE_INFECTED_PERCEPTION_PASS sight=verified occlusion=verified hearing=verified investigation=verified pack_flanking=verified")
    quit(0)

func _make_infected(parent: Node3D, target: Node3D, at: Vector3) -> CharacterBody3D:
    var actor := CharacterBody3D.new()
    actor.set_script(INFECTED_SCRIPT)
    actor.set("target", target)
    actor.position = at
    parent.add_child(actor)
    return actor
