extends Area3D
class_name AfterfallWeaponPickup

@export var weapon_id := ""
@export var ammo_class := ""
@export var amount := 0
@export var pickup_label := "SUPPLY"

func _ready() -> void:
    body_entered.connect(_on_body_entered)
    collision_layer = 0
    collision_mask = 1
    var shape_node := CollisionShape3D.new()
    var sphere := SphereShape3D.new()
    sphere.radius = 0.85
    shape_node.shape = sphere
    add_child(shape_node)
    var visual := MeshInstance3D.new()
    var mesh := BoxMesh.new()
    mesh.size = Vector3(0.62, 0.62, 0.62)
    visual.mesh = mesh
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.72, 0.52, 0.2) if not weapon_id.is_empty() else Color(0.22, 0.48, 0.62)
    material.metallic = 0.35
    material.roughness = 0.55
    visual.material_override = material
    visual.position.y = 0.55
    add_child(visual)

func _on_body_entered(body: Node3D) -> void:
    if not body.is_in_group("player") or not body.has_method("collect_weapon_pickup"):
        return
    if body.collect_weapon_pickup(weapon_id, ammo_class, amount):
        queue_free()
