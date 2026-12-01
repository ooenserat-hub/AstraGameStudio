extends SceneTree

const AIM = preload("res://scripts/aim_controller.gd")

func _initialize() -> void:
    var dead := AIM.normalize_input(Vector2(0.1, 0.1))
    assert(dead == Vector2.ZERO, "aim deadzone must suppress touch drift")
    var clamped := AIM.normalize_input(Vector2(3.0, 4.0))
    assert(is_equal_approx(clamped.length(), 1.0), "aim input must normalize")
    var right := AIM.screen_to_world(Vector2.RIGHT, Basis.IDENTITY)
    assert(right.distance_to(Vector3.RIGHT) < 0.001, "screen-right must map to camera-right")
    var up := AIM.screen_to_world(Vector2.UP, Basis.IDENTITY)
    assert(up.distance_to(Vector3.FORWARD) < 0.001, "screen-up must map to camera-forward")
    var diagonal := AIM.screen_to_world(Vector2(1.0, -1.0), Basis.IDENTITY)
    assert(is_equal_approx(diagonal.length(), 1.0), "diagonal aim must remain normalized")
    var fallback := AIM.choose_direction(Vector2.ZERO, Basis.IDENTITY, Vector3.LEFT)
    assert(fallback.distance_to(Vector3.LEFT) < 0.001, "no touch aim must preserve movement-facing fallback")
    var invalid_fallback := AIM.choose_direction(Vector2.ZERO, Basis.IDENTITY, Vector3.ZERO)
    assert(invalid_fallback.distance_to(Vector3.FORWARD) < 0.001, "zero fallback must be safe")
    print("AIM_CONTROLLER_TEST_PASS checks=7")
    quit()
