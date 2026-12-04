extends SceneTree

const INFECTED_SCRIPT = preload("res://scripts/infected.gd")
const CHARACTER_FACTORY = preload("res://scripts/character_factory.gd")

class DamageTarget extends Node3D:
    var damage_received := 0
    func take_damage(amount: int) -> void:
        damage_received += amount

class ActionRecorder extends Node:
    signal action_finished(action: String)
    var actions: Array[String] = []
    func play_action(action: String) -> bool:
        actions.append(action)
        return true
    func get_action_duration(_action: String) -> float:
        return 0.0

func _initialize() -> void:
    call_deferred("_run")

func _run() -> void:
    var world := Node3D.new()
    root.add_child(world)
    var target := DamageTarget.new()
    target.position = Vector3(0.0, 0.0, -1.5)
    world.add_child(target)

    var brute := CharacterBody3D.new()
    brute.set_script(INFECTED_SCRIPT)
    brute.configure_character(CHARACTER_FACTORY.enemy(2))
    brute.target = target
    world.add_child(brute)
    await physics_frame
    assert(brute.attack_variant == "heavy_slam", "Abomination must use its heavy slam profile")
    assert(is_instance_valid(brute._hit_flash_material), "Infected model must receive an isolated hit-flash overlay")
    brute._trigger_hit_flash()
    assert(is_instance_valid(brute._hit_flash_tween), "Hit flash must use a bounded reusable tween")
    brute.set_hit_flash_enabled(false)
    assert(is_zero_approx(brute._hit_flash_material.albedo_color.a), "Disabling hit flash must clear the overlay immediately")
    brute.set_hit_flash_enabled(true)
    assert(brute.attack_windup > 0.5, "Heavy slam must have a readable telegraph")
    assert(brute._begin_attack(), "Brute must begin an attack when ready")
    assert(not brute._begin_attack(), "Attack cooldown must prevent a second windup")
    target.position = Vector3(0.0, 0.0, -5.0)
    assert(not brute._resolve_attack(), "Attack must miss when the target exits range during windup")
    assert(target.damage_received == 0, "A cancelled attack must deal no damage")

    target.position = Vector3(0.0, 0.0, -1.5)
    brute.attack_timer = 0.0
    brute.windup_timer = 0.0
    assert(brute._begin_attack(), "Brute must recover after its cooldown is cleared")
    assert(brute._resolve_attack(), "Brute heavy slam must resolve against a valid target")
    assert(target.damage_received == roundi(float(brute.attack_damage) * 1.35), "Brute slam damage must apply its authored multiplier")

    var recorder := ActionRecorder.new()
    brute.animator = recorder
    brute.health = 100
    brute.target = null
    brute.take_damage(5)
    brute.take_damage(5)
    assert(recorder.actions.count("hurt") == 1, "Hurt animation must be throttled across rapid hits")
    brute.health = 5
    brute.take_damage(5)
    assert(recorder.actions.back() == "death", "Lethal damage must override hurt throttling")
    assert(brute.dead, "Lethal damage must enter dead state")

    var revenant := CharacterBody3D.new()
    revenant.set_script(INFECTED_SCRIPT)
    revenant.configure_character(CHARACTER_FACTORY.enemy(8))
    assert(revenant.attack_variant == "pursuit_lunge", "Revenant must use pursuit lunge profile")
    assert(revenant.attack_windup < 0.3, "Revenant attack must resolve faster than heavy archetypes")

    brute.target = null
    brute.animator = null
    recorder.free()
    revenant.free()
    world.free()
    await process_frame
    await process_frame
    print("INFECTED_COMBAT_FEEL_PASS | telegraph=PASS cooldown=PASS range_revalidation=PASS archetype_damage=PASS hurt_throttle=PASS death_priority=PASS")
    quit(0)
