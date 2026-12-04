extends RefCounted
class_name AfterfallSurvivalEngine

const MAX_NEED := 100.0
const NORMAL_BODY_TEMPERATURE := 37.0

var hunger := MAX_NEED
var thirst := MAX_NEED
var stamina := MAX_NEED
var body_temperature := NORMAL_BODY_TEMPERATURE
var fatigue := 0.0
var food_rations := 3
var water_rations := 3
var damage_accumulator := 0.0

func simulate(delta: float, moving: bool, ambient_temperature: float, sprinting: bool) -> int:
    var step := maxf(0.0, delta)
    hunger = maxf(0.0, hunger - 0.42 * step / 60.0)
    thirst = maxf(0.0, thirst - 0.68 * step / 60.0)

    if sprinting and moving:
        stamina = maxf(0.0, stamina - 22.0 * step)
        fatigue = minf(MAX_NEED, fatigue + 0.9 * step)
    else:
        stamina = minf(MAX_NEED, stamina + 15.0 * (1.0 - fatigue / 150.0) * step)
        fatigue = maxf(0.0, fatigue - 0.22 * step)

    var target_temperature := NORMAL_BODY_TEMPERATURE + clampf((ambient_temperature - 18.0) * 0.035, -1.2, 1.2)
    body_temperature = move_toward(body_temperature, target_temperature, step * 0.025)

    if hunger <= 0.0:
        damage_accumulator += 1.5 * step
    if thirst <= 0.0:
        damage_accumulator += 2.5 * step
    var thermal_stress := absf(body_temperature - NORMAL_BODY_TEMPERATURE)
    if thermal_stress > 1.4:
        damage_accumulator += (thermal_stress - 1.4) * 0.22 * step

    var damage := int(floor(damage_accumulator))
    damage_accumulator -= float(damage)
    return damage

func movement_multiplier() -> float:
    if fatigue >= 85.0:
        return 0.72
    if fatigue >= 65.0:
        return 0.86
    return 1.0

func consume_food() -> bool:
    if food_rations <= 0 or hunger >= 99.0:
        return false
    food_rations -= 1
    hunger = minf(MAX_NEED, hunger + 35.0)
    thirst = minf(MAX_NEED, thirst + 4.0)
    return true

func consume_water() -> bool:
    if water_rations <= 0 or thirst >= 99.0:
        return false
    water_rations -= 1
    thirst = minf(MAX_NEED, thirst + 42.0)
    return true

func snapshot() -> Dictionary:
    return {
        "hunger": hunger,
        "thirst": thirst,
        "stamina": stamina,
        "body_temperature": body_temperature,
        "fatigue": fatigue,
        "food_rations": food_rations,
        "water_rations": water_rations
    }
