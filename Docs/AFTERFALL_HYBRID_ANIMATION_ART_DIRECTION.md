# AFTERFALL — Hybrid Animation Art Direction

Status: Approved direction; production asset implementation is in progress.
Target: Android first, Godot 4.7.2, mobile compatibility renderer.

## Visual identity

AFTERFALL uses a **Hybrid Animation** direction: expressive stylized character design combined with believable materials, cinematic lighting, grounded proportions, readable silhouettes, and weighty animation. It must not look like primitive capsule/box mannequins, toy-like low-poly placeholders, or generic grey prototypes.

### Character requirements

- Distinct, memorable hero silhouettes and recognizable infected silhouettes.
- Expressive faces with authored eyes, brows, mouth shapes, and readable emotion at gameplay camera distance.
- Production-ready humanoid skeletons, skin weights, consistent scale, and clean deformation at shoulders, elbows, hips, and knees.
- Layered clothing, survival equipment, believable fabric/metal/skin materials, and coherent color palettes.
- Animation coverage: idle, locomotion start/stop, walk, run, sprint, turn, jump, land, climb, swim, melee wind-up/strike/recovery, firearm aim/fire/reload, hit reaction, knockdown, death, and interaction.
- Animation transitions must be blended; no single-frame pose snapping or procedural limb swinging as the final animation system.
- Character assets must be replaceable through a model/animation adapter without changing combat, survival, inventory, or AI logic.

## Asset policy

- Do not accept a model as final merely because it is free or rigged.
- Review silhouette, facial readability, topology, rig quality, animation coverage, texture/material quality, mobile draw cost, and commercial-use terms before integration.
- CC0 and permissive commercial assets may be used as source material, but must be curated and art-directed to fit AFTERFALL. Record creator, source URL, license, download date, and modifications in the third-party asset register.
- Do not ship unreviewed marketplace files, non-commercial assets, watermarked previews, raw asset bundles, or assets with unclear redistribution rights.
- Low-poly packs may be used for temporary blocking only; they do not satisfy the approved hero-character visual bar.
- No paid services or purchases are required for this development track.

## Mobile performance budgets

- Prefer one shared humanoid skeleton per character family and reuse animation clips where compatible.
- Use texture atlases/material consolidation where this does not visibly degrade the art.
- Use LODs, distance-based animation update rates, visibility culling, and pooled effects.
- Measure GPU/CPU frame time, memory, draw calls, skinning cost, and thermal behavior on a real Android device before calling the character set mobile-ready.

## Touch-control acceptance

- Movement, camera/aim, combat, traversal, vehicle, and survival actions have separate non-overlapping touch zones.
- Layout is computed from the active viewport dimensions and updates on resize/orientation changes.
- Hit radius and rendered button radius must stay in agreement.
- Releasing one finger must not cancel an action still held by another finger.
- Test landscape phone, HD landscape, full-HD landscape, and portrait fallback layouts for bounds and overlap.
- Final visual controls must use a coherent icon/label system, pressed/disabled feedback, and a user-configurable layout; debug circles are not the final UI.

## Production gates

1. Character concept approval: front/side/back silhouette, face, outfit, palette, and faction identity.
2. Asset review: rig, deformation, animation clips, materials, topology, license, and mobile cost.
3. In-engine review: correct scale/orientation, animation blending, weapon attachment, hit reactions, and camera readability.
4. Gameplay review: character remains readable during combat, traversal, weather, day/night, and crowded encounters.
5. Device gate: sustained real-device performance and touch usability; headless tests alone cannot pass this gate.

## Current implementation status

- Responsive touch-layout calculations and multi-touch action release handling are implemented and covered by viewport-layout tests.
- The current procedural humanoid factory remains a temporary fallback and **does not meet** the approved Hybrid Animation character bar.
- The current wave-based gameplay loop remains a combat sandbox, not an approved story campaign.
- No production character pack has been approved or integrated yet.
