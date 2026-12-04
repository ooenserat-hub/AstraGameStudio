extends SceneTree

const TOUCH_SCRIPT = preload("res://scripts/touch_controls.gd")

func _initialize() -> void:
    var failures: Array[String] = []
    _check_layout(Vector2(800.0, 360.0), "phone_landscape", failures)
    _check_layout(Vector2(1280.0, 720.0), "hd_landscape", failures)
    _check_layout(Vector2(1920.0, 1080.0), "full_hd", failures)
    _check_layout(Vector2(360.0, 800.0), "portrait_fallback", failures)
    if failures.is_empty():
        print("AFTERFALL_TOUCH_LAYOUT_PASS profiles=4 bounds=verified overlaps=verified")
        quit(0)
    else:
        for failure in failures:
            push_error(failure)
        quit(1)

func _check_layout(size: Vector2, profile: String, failures: Array[String]) -> void:
    var layout: Dictionary = TOUCH_SCRIPT.layout_for_size(size)
    var points: Dictionary = {
        "joystick": layout.joystick_origin,
        "aim": layout.aim_origin,
        "attack": layout.attack_center,
        "fire": layout.fire_center,
        "sprint": layout.sprint_center,
        "reload": layout.reload_center,
        "weapon": layout.weapon_center,
        "food": layout.food_center,
        "water": layout.water_center,
        "traversal": layout.traversal_center,
        "parachute": layout.parachute_center,
        "descend": layout.descend_center,
        "vehicle": layout.vehicle_center
    }
    for point_name in points:
        var point: Vector2 = points[point_name]
        if point.x < 0.0 or point.y < 0.0 or point.x > size.x or point.y > size.y:
            failures.append("%s: %s center is outside viewport" % [profile, point_name])
    var radii: Dictionary = layout.action_radii
    var action_names := ["attack", "fire", "sprint", "reload", "weapon", "food", "water", "traversal", "parachute", "descend", "vehicle"]
    var action_keys := [&"attack", &"fire_weapon", &"sprint", &"reload_weapon", &"weapon_next", &"use_food", &"use_water", &"traversal_action", &"deploy_parachute", &"traversal_descend", &"vehicle_interact"]
    for i in range(action_names.size()):
        for j in range(i + 1, action_names.size()):
            var a: Vector2 = points[action_names[i]]
            var b: Vector2 = points[action_names[j]]
            var min_distance := float(radii[action_keys[i]]) + float(radii[action_keys[j]])
            if a.distance_to(b) < min_distance:
                failures.append("%s: %s and %s touch targets overlap" % [profile, action_names[i], action_names[j]])
    var joystick: Vector2 = layout.joystick_origin
    var aim: Vector2 = layout.aim_origin
    if joystick.distance_to(aim) < float(layout.joystick_radius) * 1.42 + float(layout.aim_radius) * 1.52:
        failures.append("%s: movement and aim touch zones overlap" % profile)
