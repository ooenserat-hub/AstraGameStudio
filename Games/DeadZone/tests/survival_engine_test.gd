extends SceneTree

const SURVIVAL = preload("res://scripts/survival_engine.gd")

func _initialize() -> void:
    var state = SURVIVAL.new()
    assert(state.hunger == 100.0)
    assert(state.thirst == 100.0)
    assert(state.stamina == 100.0)

    state.simulate(10.0, true, 18.0, true)
    assert(state.stamina < 100.0, "sprinting must consume stamina")
    assert(state.fatigue > 0.0, "sprinting must increase fatigue")
    assert(state.hunger < 100.0, "time must consume hunger")
    assert(state.thirst < 100.0, "time must consume thirst")

    var stamina_after_sprint: float = state.stamina
    state.simulate(2.0, false, 18.0, false)
    assert(state.stamina > stamina_after_sprint, "rest must recover stamina")

    # The short simulation above only reduces needs slightly. Make the
    # consumption precondition explicit instead of expecting a ration at 99.9%.
    state.hunger = 70.0
    var hunger_before_food: float = state.hunger
    assert(state.consume_food(), "available ration should be consumable while hungry")
    assert(state.hunger > hunger_before_food, "food must restore hunger")
    assert(state.snapshot().food_rations == 2)

    state.thirst = 70.0
    var thirst_before_water: float = state.thirst
    assert(state.consume_water(), "available water ration should be consumable while thirsty")
    assert(state.thirst > thirst_before_water, "water must restore thirst")
    assert(state.snapshot().water_rations == 2)

    state.fatigue = 90.0
    assert(state.movement_multiplier() < 1.0, "high fatigue must reduce movement speed")

    print("DEAD_ZONE_SURVIVAL_TESTS=PASS")
    quit(0)
