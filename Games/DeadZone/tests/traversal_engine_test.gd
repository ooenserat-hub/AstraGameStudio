extends SceneTree

const TRAVERSAL = preload("res://scripts/traversal_engine.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var body := CharacterBody3D.new()
    root.add_child(body)
    var engine = TRAVERSAL.new()
    body.add_child(engine)
    await physics_frame

    assert(engine.begin_climb(body, Vector3(0.0, 1.0, -1.0), Vector3.FORWARD), "climb should attach to a valid wall normal")
    assert(engine.mode == TRAVERSAL.Mode.CLIMB, "climb state should be active")
    assert(engine.tick(body, 0.1, Vector2(0.0, -1.0), false, false, false), "climb state should own movement")
    engine.detach(body)
    assert(engine.mode == TRAVERSAL.Mode.GROUND, "climb detach should restore ground state")

    assert(engine.attach_zipline(body, Vector3.ZERO, Vector3(10.0, 0.0, 0.0)), "valid zipline endpoints should attach")
    assert(engine.tick(body, 1.0, Vector2.ZERO, false, false, false), "zipline should own movement on its final frame")
    assert(engine.mode == TRAVERSAL.Mode.GROUND, "zipline should detach at its endpoint")

    body.velocity.y = -4.0
    assert(engine.deploy_parachute(body), "parachute should deploy during a fall")
    assert(engine.tick(body, 0.1, Vector2.ZERO, false, false, false), "parachute should control descent")
    assert(engine.mode == TRAVERSAL.Mode.PARACHUTE, "parachute state should remain active while airborne")
    engine.detach(body)

    engine.enter_water(0.0)
    assert(engine.mode == TRAVERSAL.Mode.SWIM, "water entry should enable swimming")
    var oxygen_before: float = engine.oxygen
    engine.tick(body, 1.0, Vector2.ZERO, false, true, false)
    assert(engine.mode == TRAVERSAL.Mode.DIVE, "dive input should switch to dive state")
    assert(engine.oxygen < oxygen_before, "diving should consume oxygen")
    engine.tick(body, 0.5, Vector2.ZERO, false, false, false)
    assert(engine.mode == TRAVERSAL.Mode.SWIM, "releasing dive should return to swim state")
    engine.exit_water()
    assert(engine.mode == TRAVERSAL.Mode.GROUND, "leaving water should restore ground state")

    engine.begin_fast_rope(body, Vector3(0.0, 8.0, 0.0), 12.0)
    assert(engine.mode == TRAVERSAL.Mode.FAST_ROPE, "fast-rope anchor should start a descent")
    engine.tick(body, 0.1, Vector2.ZERO, true, false, false)
    assert(body.velocity.y < 0.0, "fast rope should descend under controlled speed")

    body.free()
    await process_frame
    print("DEAD_ZONE_TRAVERSAL_STATE_MACHINE_PASS")
    quit()
