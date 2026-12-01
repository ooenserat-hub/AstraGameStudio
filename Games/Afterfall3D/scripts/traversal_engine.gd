extends Node
class_name AfterfallTraversalEngine

signal mode_changed(previous_mode: int, current_mode: int)
signal traversal_completed(mode: int)
signal oxygen_changed(current: float, maximum: float)
signal traversal_warning(message: String)

enum Mode { GROUND, CLIMB, RAPPEL, ZIPLINE, PARACHUTE, FAST_ROPE, SWIM, DIVE }

@export var climb_speed := 2.8
@export var rappel_speed := 2.2
@export var zipline_speed := 12.0
@export var parachute_horizontal_speed := 5.5
@export var parachute_sink_speed := 2.1
@export var swim_speed := 3.2
@export var dive_speed := 2.0
@export var fast_rope_speed := 3.0
@export var max_oxygen := 25.0
@export var oxygen_recovery_rate := 5.0

var mode: Mode = Mode.GROUND
var anchor_position := Vector3.ZERO
var surface_normal := Vector3.FORWARD
var rope_limit := 18.0
var zipline_start := Vector3.ZERO
var zipline_end := Vector3.ZERO
var zipline_progress := 0.0
var oxygen := 25.0
var oxygen_emit_timer := 0.0
var water_surface_y := 0.0
var parachute_deployed := false
var _last_body_position := Vector3.ZERO

func is_active() -> bool:
    return mode != Mode.GROUND

func begin_climb(body: CharacterBody3D, contact: Vector3, normal: Vector3) -> bool:
    if mode != Mode.GROUND or normal.length_squared() < 0.5:
        return false
    anchor_position = contact
    surface_normal = normal.normalized()
    body.global_position = contact + surface_normal * 0.58 + Vector3.UP * 0.05
    body.velocity = Vector3.ZERO
    _set_mode(Mode.CLIMB)
    return true

func begin_rappel(body: CharacterBody3D, anchor: Vector3, maximum_length := 22.0) -> bool:
    if mode != Mode.GROUND:
        return false
    anchor_position = anchor
    rope_limit = maxf(3.0, maximum_length)
    _last_body_position = body.global_position
    body.velocity = Vector3.ZERO
    _set_mode(Mode.RAPPEL)
    return true

func attach_zipline(body: CharacterBody3D, start: Vector3, finish: Vector3) -> bool:
    if mode != Mode.GROUND or start.distance_to(finish) < 3.0:
        return false
    zipline_start = start
    zipline_end = finish
    zipline_progress = 0.0
    body.global_position = start
    body.velocity = Vector3.ZERO
    _set_mode(Mode.ZIPLINE)
    return true

func deploy_parachute(body: CharacterBody3D) -> bool:
    if mode != Mode.GROUND or body.is_on_floor() or body.velocity.y > -0.25:
        return false
    parachute_deployed = true
    _set_mode(Mode.PARACHUTE)
    return true

func begin_fast_rope(body: CharacterBody3D, anchor: Vector3, rope_length := 16.0) -> bool:
    if mode != Mode.GROUND:
        return false
    anchor_position = anchor
    rope_limit = maxf(3.0, rope_length)
    _last_body_position = body.global_position
    body.velocity = Vector3.ZERO
    _set_mode(Mode.FAST_ROPE)
    return true

func enter_water(surface_y: float) -> void:
    water_surface_y = surface_y
    if mode == Mode.GROUND:
        oxygen = max_oxygen
        _set_mode(Mode.SWIM)

func exit_water() -> void:
    if mode == Mode.SWIM or mode == Mode.DIVE:
        _set_mode(Mode.GROUND)

func detach(body: CharacterBody3D) -> void:
    if mode == Mode.ZIPLINE:
        var direction := (zipline_end - zipline_start).normalized()
        body.velocity = direction * zipline_speed * 0.65
    elif mode == Mode.PARACHUTE:
        body.velocity.y = minf(body.velocity.y, -5.0)
        parachute_deployed = false
    elif mode == Mode.CLIMB or mode == Mode.RAPPEL or mode == Mode.FAST_ROPE:
        body.velocity = Vector3.DOWN * 1.5
    _set_mode(Mode.GROUND)

func tick(body: CharacterBody3D, delta: float, movement: Vector2, descend: bool, dive: bool, action_pressed: bool) -> bool:
    if mode == Mode.GROUND:
        oxygen = minf(max_oxygen, oxygen + oxygen_recovery_rate * delta)
        return false

    if action_pressed:
        detach(body)
        return true

    var horizontal := Vector3(movement.x, 0.0, movement.y)
    if horizontal.length_squared() > 1.0:
        horizontal = horizontal.normalized()

    match mode:
        Mode.CLIMB:
            var lateral := Vector3(surface_normal.z, 0.0, -surface_normal.x)
            body.velocity = lateral * movement.x * climb_speed
            body.velocity += Vector3.UP * (-movement.y) * climb_speed
            body.velocity -= surface_normal * 0.2
            if body.is_on_floor() and movement.y > 0.25:
                detach(body)
                return true
        Mode.RAPPEL:
            var traveled := absf(body.global_position.y - _last_body_position.y)
            if traveled >= rope_limit:
                detach(body)
                return true
            body.velocity = horizontal * (climb_speed * 0.45)
            body.velocity.y = -rappel_speed if descend else -0.75
        Mode.FAST_ROPE:
            var traveled := absf(body.global_position.y - _last_body_position.y)
            if traveled >= rope_limit:
                detach(body)
                return true
            body.velocity = horizontal * (climb_speed * 0.35)
            body.velocity.y = -fast_rope_speed
        Mode.ZIPLINE:
            var distance := zipline_start.distance_to(zipline_end)
            zipline_progress = minf(1.0, zipline_progress + (zipline_speed * delta / distance))
            var next_position := zipline_start.lerp(zipline_end, zipline_progress)
            body.velocity = (next_position - body.global_position) / maxf(delta, 0.001)
            if zipline_progress >= 1.0:
                body.global_position = zipline_end
                traversal_completed.emit(Mode.ZIPLINE)
                detach(body)
                return true
        Mode.PARACHUTE:
            if body.is_on_floor():
                parachute_deployed = false
                _set_mode(Mode.GROUND)
                traversal_completed.emit(Mode.PARACHUTE)
                return false
            body.velocity.x = horizontal.x * parachute_horizontal_speed
            body.velocity.z = horizontal.z * parachute_horizontal_speed
            body.velocity.y = maxf(-parachute_sink_speed, body.velocity.y - 1.4 * delta)
        Mode.SWIM, Mode.DIVE:
            if body.global_position.y > water_surface_y + 1.2:
                exit_water()
                return false
            if dive:
                _set_mode(Mode.DIVE)
            elif mode == Mode.DIVE and not dive:
                _set_mode(Mode.SWIM)
            body.velocity.x = horizontal.x * swim_speed
            body.velocity.z = horizontal.z * swim_speed
            body.velocity.y = -dive_speed if mode == Mode.DIVE else clampf((water_surface_y + 0.9 - body.global_position.y) * 1.8, -1.0, 2.2)
            if mode == Mode.DIVE:
                oxygen = maxf(0.0, oxygen - delta)
            else:
                oxygen = minf(max_oxygen, oxygen + oxygen_recovery_rate * delta)
            oxygen_emit_timer -= delta
            if oxygen_emit_timer <= 0.0:
                oxygen_emit_timer = 0.5
                oxygen_changed.emit(oxygen, max_oxygen)
            if oxygen <= 0.0:
                traversal_warning.emit("OXYGEN DEPLETED — RETURN TO THE SURFACE")
                body.velocity.y = maxf(body.velocity.y, 1.4)
                _set_mode(Mode.SWIM)

    return true

func snapshot() -> Dictionary:
    return {
        "mode": Mode.keys()[mode].to_lower(),
        "oxygen": oxygen,
        "max_oxygen": max_oxygen,
        "parachute_deployed": parachute_deployed,
        "zipline_progress": zipline_progress
    }

func _set_mode(next_mode: Mode) -> void:
    if mode == next_mode:
        return
    var previous := mode
    mode = next_mode
    mode_changed.emit(previous, mode)
