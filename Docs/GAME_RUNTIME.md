# Starfall Runtime and Export

## Current runtime
Starfall is a standalone 2D browser game using HTML Canvas and JavaScript. It is served by AstraGameStudio at `/game/` and registered in `Games/FirstPlayable/game.json`.

It is not an Unreal project, native Windows executable, or Android APK.

## PWA support
The platform and game expose a web app manifest and a same-origin service worker. The service worker pre-caches the platform shell and Starfall static files. API requests under `/api/` are deliberately network-only and are never cached.

Offline behavior is therefore limited:
- The cached UI and game shell can open after a successful first load.
- Project management, database operations, diagnostics, and game registry API calls require the local API server.
- Browser installation/offline behavior must be verified on the target browser/device; HTTP endpoint checks alone do not prove browser installation or offline execution.

## Portable export
Run from PowerShell at the repository root:

```powershell
.\Tools\export-starfall.ps1
```

The script creates a portable ZIP in `Builds/Exports` containing only the game entry page, stylesheet, runtime JavaScript, manifest, and this README. It does not bundle the AstraGameStudio API or database.

To run the exported game, extract the ZIP and open `index.html` in a modern browser. Browser security policies may restrict some features when opening files directly; for reliable local play, serve the extracted directory with a local static HTTP server.

## Next engineering gates
1. Browser gameplay test: keyboard, touch, firing, collisions, restart, score persistence.
2. Verify PWA installation and offline launch on Windows and Android browsers.
3. Add a proper native wrapper only after selecting and validating an Android packaging toolchain.
4. Add Unreal project/build integration only when Unreal Engine and required SDKs are available.

## Verified browser checks (BLADE / Chrome Headless)
A real Chromium browser session loaded Starfall at the local API origin. The canvas initialized at 721×358 CSS pixels, the Start control hid the overlay, and after seven seconds of simulated keyboard fire input the score advanced to 5 while the player retained all 3 lives. This confirms the browser runtime loop and basic input path, but is not a full gameplay balance test.

The PWA service worker reached the activated state and populated all 16 expected shell/game cache entries. With Chromium network emulation switched offline, navigating again to `/game/` returned the cached Starfall page with its canvas and service-worker controller intact. This is an actual browser offline-shell check; API-backed project management remains unavailable offline by design.

Reproducible local checks (requires Chrome installed, the Astra API running on port 8790, and Chrome remote debugging on port 9222):
- `node Tools/browser-smoke-test.mjs`
- `node Tools/pwa-offline-test.mjs`

## Android debug APK (2026-11-30)
A minimal native Android WebView shell was added under `Android/Starfall`. It packages the Starfall HTML, CSS, JavaScript and game manifest into app assets and loads them locally in landscape mode. The app uses Android WebView with JavaScript and DOM storage enabled; it does not require the AstraGameStudio server at runtime.

Build command (Windows PowerShell):
```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Tools\build-starfall-android.ps1
```
Output: `Builds/Android/Starfall-Android-debug.apk`.

The APK was compiled using the locally installed Android SDK (platform android-36, Build Tools 37.0.0), D8, zipalign and apksigner. Signature verification passed for APK signature schemes v1, v2 and v3. The APK archive was inspected and contains `classes.dex`, AndroidManifest.xml and the four required game assets. SHA-256 is recorded in the build output.

**Important limits:** this is a debug-signed APK using a local debug keystore, not a release-signed production package. No Android device or emulator was connected to BLADE during this build, so installation, startup, touch behavior and gameplay on a physical phone remain unverified. The debug keystore must not be used as a production signing key or published.


## Local Search Engine (migration 003)
AstraGameStudio now includes a built-in full-text search service backed by SQLite FTS5, which is part of the SQLite build already used by Node's `node:sqlite`. This avoids adding a separate high-memory search daemon or a paid cloud dependency.

Search API: `GET /api/v1/search?q=<terms>&limit=30` (limit 1–100). The local index covers the Starfall game catalog and current project, asset, task and plugin records. The index is rebuilt from the current database records when a search is submitted, so metadata changes appear without a background indexing service. Search is local-only and does not crawl or search the public internet.

UI: open the **Search** section in AstraGameStudio. Search is full-text token matching with ranked results; it is not semantic/vector search and it does not download assets or execute plugins.

## Open-source engine research and selection
- **SQLite FTS5**: selected for the built-in local workspace index because SQLite is already embedded in the platform, FTS5 is available in the installed Node SQLite runtime, and it avoids a second always-running process.
- **Meilisearch Community Edition**: MIT-licensed and self-hostable; a good later upgrade if the asset/document catalog becomes large or needs typo-tolerant and hybrid search. Enterprise-only capabilities have separate terms, so review the exact edition before adopting. See https://github.com/meilisearch/meilisearch.
- **SearXNG**: AGPL-3.0 self-hosted metasearch that aggregates public search services; it does not build its own web crawl index. Keep it as an optional web-research connector, not the internal workspace index. See https://github.com/searxng/searxng.
- **OpenSearch**: Apache-2.0 distributed search and analytics, but its operational footprint is excessive for the current 3.6 GB RAM development PC. See https://github.com/opensearch-project/OpenSearch.

Only SQLite FTS5 has been integrated and tested. Meilisearch, SearXNG and OpenSearch have not been installed or started. This preserves the zero-cost, low-resource local-first constraint.
