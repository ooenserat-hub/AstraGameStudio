extends Area3D
class_name AfterfallScrap

var amount := 5
var spin := 0.0

func _ready() -> void:
    _build_pickup()
    body_entered.connect(_on_body_entered)

func _process(delta: float) -> void:
    spin += delta
    rotation.y = spin * 1.8
    position.y = 0.45 + sin(spin * 2.4) * 0.08

func _build_pickup() -> void:
    var mesh := MeshInstance3D.new()
    var prism := PrismMesh.new()
    prism.size = Vector3(0.48, 0.48, 0.48)
    mesh.mesh = prism
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.78, 0.55, 0.23)
    material.metallic = 0.72
    material.roughness = 0.28
    material.emission_enabled = true
    material.emission = Color(0.22, 0.12, 0.025)
    mesh.material_override = material
    add_child(mesh)
    var collision := CollisionShape3D.new()
    var shape := SphereShape3D.new()
    shape.radius = 0.85
    collision.shape = shape
    add_child(collision)

func _on_body_entered(body: Node3D) -> void:
    if body.is_in_group("player") and body.has_method("collect_scrap"):
        body.collect_scrap(amount)
        queue_free()
