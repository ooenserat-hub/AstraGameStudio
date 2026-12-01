extends SceneTree

const WEAPON_SCRIPT = preload("res://scripts/weapon_system.gd")
const INFECTED_SCRIPT = preload("res://scripts/infected.gd")
const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var world := Node3D.new()
    root.add_child(world)
    var player := CharacterBody3D.new()
    world.add_child(player)
    var weapons = WEAPON_SCRIPT.new()
    player.add_child(weapons)
    weapons.initialize(player)
    var enemy := CharacterBody3D.new()
    enemy.set_script(INFECTED_SCRIPT)
    enemy.position = Vector3(0.0, 0.0, -5.0)
    enemy.target = null
    enemy.configure_character(CHARACTER_FACTORY.enemy(0))
    world.add_child(enemy)
    await physics_frame
    await physics_frame
    var before: int = enemy.health
    var fired: bool = weapons.fire(player, Vector3.FORWARD)
    assert(fired, "pistol should fire when loaded")
    assert(enemy.health == before - 24, "hitscan must damage the enemy in the firing lane")
    assert(weapons.snapshot().ammo_in_magazine == 11, "firing must consume one round")
    assert(world.get_child_count() == 3, "confirmed hit must spawn a short-lived world impact effect")
    world.free()
    await process_frame
    print("WEAPON_HITSCAN_INTEGRATION_PASS")
    quit()
