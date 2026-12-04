extends SceneTree

const SURVIVAL_ENGINE = preload("res://scripts/survival_engine.gd")
var failures := 0

func _initialize() -> void:
    call_deferred("_run")

func _check(condition: bool, message: String) -> void:
    if not condition:
        failures += 1
        push_error("SURVIVAL TEST FAILED: " + message)

func _run() -> void:
    var survival = SURVIVAL_ENGINE.new()
    _check(survival.hunger == 100.0, "new hunger starts full")
    _check(survival.thirst == 100.0, "new thirst starts full")
    _check(survival.stamina == 100.0, "new stamina starts full")

    survival.simulate(60.0, true, 18.0, true)
    _check(survival.hunger < 100.0, "hunger decreases over time")
    _check(survival.thirst < 100.0, "thirst decreases over time")
    _check(survival.stamina < 100.0, "sprinting consumes stamina")
    _check(survival.fatigue > 0.0, "sprinting increases fatigue")

    survival.hunger = 70.0
    var food_before: int = survival.food_rations
    _check(survival.consume_food(), "food ration is consumable when hungry")
    _check(survival.food_rations == food_before - 1, "food stock decreases")
    _check(survival.hunger > 70.0, "food restores hunger")

    survival.thirst = 70.0
    var water_before: int = survival.water_rations
    _check(survival.consume_water(), "water ration is consumable when thirsty")
    _check(survival.water_rations == water_before - 1, "water stock decreases")
    _check(survival.thirst > 70.0, "water restores thirst")

    survival.food_rations = 0
    survival.water_rations = 0
    _check(not survival.consume_food(), "food cannot be consumed after supplies run out")
    _check(not survival.consume_water(), "water cannot be consumed after supplies run out")

    survival.hunger = 0.0
    survival.thirst = 0.0
    var damage: int = survival.simulate(2.0, false, 18.0, false)
    _check(damage >= 8, "starvation and dehydration cause health damage")

    if failures > 0:
        push_error("AFTERFALL_SURVIVAL_TESTS=FAIL count=" + str(failures))
        quit(1)
    else:
        print("AFTERFALL_SURVIVAL_TESTS=PASS checks=16")
        quit(0)
