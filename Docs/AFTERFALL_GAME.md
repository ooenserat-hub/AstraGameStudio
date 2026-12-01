# Afterfall — Survival Protocol

## Product direction
- Platform: Android first; local browser runtime is the current playable development target.
- Genre: top-down survival / scavenging.
- Commercial intent: free-to-play with optional cosmetic purchases. No payment SDK, store, ads, analytics collection or monetization is implemented in this alpha.
- Visual direction: premium dark-natural palette, atmospheric lighting, responsive Canvas rendering and original procedural placeholder art.
- Current browser-game version: 0.2.0 alpha.

## Current playable loop
1. Move through an abandoned sector.
2. Avoid infected enemies and use melee attacks.
3. Defeated enemies drop scrap.
4. Collect scrap and survive an escalating enemy wave.
5. Health and stamina constrain survival; the first session has a two-minute survival horizon.

## Local progression save
- Versioned local save schema (`astra.afterfall.progress`, schema v1) stores run totals, victories, total kills/scrap/score/survival time, best score/wave, and longest run.
- Invalid or out-of-range data is normalized; schema v0 migrates; blocked/quota-exceeded storage never crashes the game and is reported in the career strip.
- Progress is device-local and is not uploaded or synchronized.

## Controls
- Desktop: WASD / arrow keys to move, Space to attack.
- Touch: drag on the playfield to move, attack button to strike.
- The canvas scales to the viewport and caps device pixel ratio at 2.

## QA contract
- Browser route: /afterfall/
- Assets: /afterfall.css and /afterfall.js
- Test profile: afterfall
- Deterministic scenario: afterfall-survival
- Test controls are exposed only when astraTest=1 is requested from a loopback hostname.
- The deterministic acceptance scenario covers keyboard movement, melee kill, enemy removal, scrap collection, damage and continued survival after a hit.

## Release gates — not yet passed
- [ ] Human playtest on at least two Android screen sizes and one physical Android device.
- [ ] Verify touch controls, safe areas, frame pacing, battery/thermal behavior and pause/resume.
- [ ] Replace procedural placeholders with original production 2D/3D art, animation, VFX and sound.
- [ ] Add save system, settings, accessibility and localization review.
- [ ] Balance difficulty using repeated playtests and telemetry with explicit privacy consent.
- [ ] Implement server-authoritative accounts/inventory only if online features are approved.
- [ ] Implement store-compliant purchases, restore flow, refunds and parental protections before monetization.
- [ ] Build, sign and install a release APK with a reproducible Android toolchain.
- [ ] Complete privacy, content-rating, security and store policy review.

## Honest status
This is a playable alpha slice, not a commercially releasable or revenue-enabled product. The current runtime is Canvas 2D; the premium visual direction is an art target, not a claim of finished AAA graphics. The existing Unreal-first platform decision remains unchanged; an Unreal production build has not been verified on this workstation.
## Android debug package evidence
- Native shell: Android WebView activity, package ID com.astragamestudio.afterfall.
- Android min SDK 23; target SDK 35.
- Build host: Windows 11 workstation, JDK 21, Android SDK Platform 36, Build Tools 36.0.0.
- APK packaging: aapt resource packaging, javac + D8, zipalign, apksigner.
- Output: Android/Afterfall/build/Afterfall-debug.apk (local debug build only).
- APK size: 16,925 bytes.
- SHA-256: 84ABB7DA1B08062FC115F4BA7D58582799CFE27A8EB71D4C9F23154A2FA95B48.
- Orientation: portrait; app is configured for offline local assets only.
- Signature verification: v1, v2 and v3 signatures passed; zip alignment verification passed.
- The debug signing keystore is generated in the host temporary directory and is not stored in the repository.
- No Android device or emulator was connected to ADB during this build. Installation, actual-device rendering, lifecycle and thermal behavior remain unverified.

## Browser acceptance evidence
- Command: node --test --test-concurrency=1 Tests/afterfall-gameplay.e2e.test.mjs Tests/api.test.mjs Tests/game-test-profile-registry.test.mjs Tests/gameplay-scenario-registry.test.mjs
- Result: 13 tests passed, 0 failed.
- The Afterfall Playwright scenario passed on desktop (1280×800) and mobile/touch (390×844), including movement, scrap collection, melee elimination, enemy removal, damage handling and continued play after one hit.
- The API catalog, game page and nested CSS/JavaScript routes returned successful responses.
- These are automated browser acceptance results, not a substitute for a physical Android playtest or human assessment of fun and balance.


## Engine decision update — 2026-12-01
The approved production direction is now Godot 4.7.2 and a separate native 3D project at `Games/Afterfall3D/`. The Canvas 2D build documented above is retained as the legacy browser alpha and is not the new 3D production target. See `Docs/AFTERFALL_GODOT_3D.md` for current implementation, host constraints, and unverified gates.
