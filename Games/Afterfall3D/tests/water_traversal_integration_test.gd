extends SceneTree

const PLAYER_SCRIPT = preload("res://scripts/player.gd")
const TRAVERSAL_SCRIPT = preload("res://scripts/traversal_engine.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var player = PLAYER_SCRIPT.new()
    root.add_child(player)
    player.set_physics_process(false)
    await process_frame

    assert(player.water_contact_count == 0, "player must begin outside water")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.GROUND, "player must begin in ground traversal mode")

    # Adjacent/overlapping Area3D volumes each contribute one contact.
    player.enter_water(2.5)
    player.enter_water(2.5)
    assert(player.water_contact_count == 2, "overlapping water volumes must be reference-counted")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.SWIM, "first water contact must start swimming")

    player.traversal.tick(player, 1.0, Vector2.ZERO, false, true, false)
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.DIVE, "dive input must switch swim mode into dive")
    assert(is_equal_approx(player.traversal.oxygen, player.traversal.max_oxygen - 1.0), "diving must consume oxygen")

    player.traversal.tick(player, 0.5, Vector2.ZERO, false, false, false)
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.SWIM, "releasing dive input must return to swimming")

    player.exit_water()
    assert(player.water_contact_count == 1, "leaving one overlapping volume must retain one water contact")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.SWIM, "leaving one overlapping volume must not eject player from water")

    player.exit_water()
    assert(player.water_contact_count == 0, "leaving the final volume must clear water contacts")
    assert(player.traversal.mode == TRAVERSAL_SCRIPT.Mode.GROUND, "leaving the final volume must return player to ground mode")

    player.exit_water()
    assert(player.water_contact_count == 0, "extra exit notifications must not underflow water contact count")
    player.queue_free()
    await process_frame
    print("AFTERFALL_WATER_TRAVERSAL_PASS overlap_refcount=verified swim_dive=verified oxygen=verified final_exit=verified")
    quit(0)
