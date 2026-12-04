extends RefCounted
class_name AfterfallAimController

static func normalize_input(value: Vector2, deadzone: float = 0.18) -> Vector2:
    if value.length() <= deadzone:
        return Vector2.ZERO
    return value.limit_length(1.0).normalized()

static func screen_to_world(value: Vector2, camera_basis: Basis) -> Vector3:
    var input := normalize_input(value)
    if input == Vector2.ZERO:
        return Vector3.ZERO
    var right := camera_basis.x
    right.y = 0.0
    right = right.normalized()
    var forward := -camera_basis.z
    forward.y = 0.0
    forward = forward.normalized()
    var direction := right * input.x + forward * -input.y
    return direction.normalized() if direction.length_squared() > 0.0001 else Vector3.ZERO

static func choose_direction(aim_input: Vector2, camera_basis: Basis, fallback: Vector3) -> Vector3:
    var aimed := screen_to_world(aim_input, camera_basis)
    if aimed.length_squared() > 0.0001:
        return aimed
    var safe_fallback := Vector3(fallback.x, 0.0, fallback.z)
    return safe_fallback.normalized() if safe_fallback.length_squared() > 0.0001 else Vector3.FORWARD
