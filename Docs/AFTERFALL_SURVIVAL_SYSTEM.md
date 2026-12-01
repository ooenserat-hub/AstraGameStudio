# AFTERFALL — Survival Systems Implementation Record

## Current implementation

The Godot 4.7.2 player owns one `AfterfallSurvivalEngine` instance. The engine is independent of the player scene and exposes deterministic simulation and snapshot methods.

- Hunger and thirst decrease with elapsed simulation time.
- Sprinting consumes stamina and increases fatigue.
- Resting restores stamina and reduces fatigue.
- High fatigue reduces movement speed through `movement_multiplier()`.
- Ambient temperature changes body temperature; critical body temperature, starvation, and dehydration accumulate damage.
- Three food rations and three water rations are available at a fresh run.
- Food and water are consumed through keyboard actions (F and R) and mobile touch controls.
- The HUD displays health, hunger, thirst, stamina, body temperature, fatigue, remaining rations, scrap, and wave.

## Input

| Action | Desktop | Android touch |
|---|---|---|
| Move | WASD / arrows | Virtual joystick |
| Sprint | Shift | RUN |
| Attack | Space / J | HIT |
| Consume food | F | FOOD |
| Drink water | R | WATER |

## Validation

Run the focused project tests:

```powershell
node --test Tests\afterfall-godot-project.test.mjs Tests\afterfall-android-wrapper.test.mjs
```

Run the engine-level survival assertions:

```powershell
& $Godot --headless --path Games\Afterfall3D --script res://tests/survival_system_test.gd
```

Then run import and runtime smoke checks:

```powershell
& $Godot --headless --editor --path Games\Afterfall3D --quit
& $Godot --headless --path Games\Afterfall3D --quit-after 120
```

## Known limitations

- Ambient temperature is currently a player export/default and is not yet driven by a biome or weather system.
- No hydration/food pickups, crafting, inventory UI, shelter, fire, medical treatment, or persistent survival save integration yet.
- Injury currently reduces movement speed when explicitly applied; enemy hit locations and injury-specific recovery are not implemented.
- Survival rates are tuning values for the current alpha and require playtesting.
- Passing headless tests does not establish Android device performance, touch ergonomics, or visual quality.

## Status

**Partially implemented and headless-tested.** This is an integrated gameplay subsystem, not a complete survival simulation.
