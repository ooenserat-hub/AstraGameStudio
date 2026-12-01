# Afterfall 3D Character Roster

## Visual direction

Realistic-inspired survival horror. The current characters are original, runtime-generated modular 3D meshes with muted material palettes, layered silhouettes, role-specific gear and shared pivot-based animation. They are not scanned, photorealistic or final production character assets. Replace the procedural meshes with authored rigged models when licensed/original art assets are available.

## Survivors — playable roster

| ID | Character | Role | Health | Speed | Damage | Visual identity |
|---|---|---|---:|---:|---:|---|
| iron_warden | Iron Warden | Vanguard | 145 | 5.2 | 58 | Heavy plated armor and reinforced chest |
| shadow_hunter | Shadow Hunter | Scout | 85 | 7.6 | 34 | Dark hood and light silhouette |
| plague_doctor | Plague Doctor | Medic | 105 | 5.8 | 40 | Respirator mask and field coat |
| ash_berserker | Ash Berserker | Bruiser | 125 | 6.0 | 72 | Heavy shoulder and chest armor |
| field_engineer | Field Engineer | Technician | 110 | 5.9 | 43 | Utility pouch and tool rig |
| last_sentinel | Last Sentinel | Defender | 135 | 5.1 | 48 | Reinforced shield profile |
| dust_runner | Dust Runner | Survivor | 95 | 7.0 | 38 | Scavenged pack and earth-tone gear |
| dusk_exorcist | Dusk Exorcist | Disruptor | 100 | 6.1 | 52 | Relic-like chest ornament |

## Infected — enemy roster

| ID | Character | Role | Health | Speed | Damage | Visual identity |
|---|---|---|---:|---:|---:|---|
| hollow_man | The Hollow Man | Stalker | 65 | 2.7 | 10 | Tall, narrow silhouette and glowing eyes |
| blood_reaper | Blood Reaper | Leech | 78 | 3.8 | 8 | Lean dark-red infected |
| the_abomination | The Abomination | Brute | 190 | 1.65 | 22 | Oversized torso and heavy frame |
| night_stalker | Night Stalker | Ambusher | 58 | 4.2 | 12 | Low, forward-leaning profile |
| screamer | The Screamer | Disruptor | 72 | 2.5 | 7 | Thin, pale silhouette |
| spitter | Rot Spitter | Ranged archetype | 82 | 2.0 | 13 | Hunched, mutated profile |
| pale_wraith | Pale Wraith | Phaser archetype | 60 | 3.4 | 11 | Pale veil-like head silhouette |
| grave_matriarch | Grave Matriarch | Alpha | 240 | 2.15 | 18 | Large frame and crown-like protrusions |

## Implemented

- Eight selectable survivors through the in-game operative selector.
- Eight infected archetypes are selected across the wave spawn sequence.
- Character-specific base health, movement speed, attack damage and attack timing.
- Modular procedural meshes with distinct material palettes, proportions and gear silhouettes.
- Shared procedural idle, locomotion, attack, hurt and death animation states.
- Character roster is registered in game.json and covered by structural tests.

## Not yet implemented

- Unique active abilities, cooldowns, skill trees and character progression.
- Final authored high-detail meshes, UVs, PBR texture sets, facial rigs and motion-captured animation.
- Unique attack moves, ranged attacks, boss phases, voice, sound and cinematic finishers.
- Android device performance profiling and visual QA.

The roster is a playable engineering pass, not a claim of final AAA art quality.
