# Open Source Integration Status

Last inspected on BLADE (Windows): 2026-11-30.

## Current implementation status

| Integration | Registry | API | UI | Local runtime | Full workflow |
|---|---|---|---|---|---|
| Godot | Implemented | Implemented | Implemented | Not detected | Adapter implemented; real runtime workflow pending |
| Blender | Implemented | Implemented | Implemented | Not detected | Adapter implemented; real runtime export pending |
| Krita | Implemented | Implemented | Implemented | Not detected; host RAM below official 4 GB minimum | Adapter implemented; real runtime export pending |
| Material Maker | Implemented | Implemented | Implemented | Not detected | Adapter implemented; real runtime export pending |
| Tracy Profiler | Implemented | Implemented | Implemented | Not detected | Native C/C++ overlay and inspection API implemented; real profiler session pending |
| Playwright Core | Implemented | Implemented | Implemented | Vendored 1.65.1; local Edge/Chromium-compatible browser detected | Existing browser-game QA workflow verified |

The API is local-only under the existing loopback/origin checks:
- `GET /api/v1/integrations`
- `GET /api/v1/integrations/:id`
- `POST /api/v1/projects/:projectId/godot` with `operation: import | run | export`
- `POST /api/v1/projects/:projectId/blender/export-glb` with `inputPath` and `outputPath`
- `POST /api/v1/projects/:projectId/krita/export-image` with `inputPath` and `outputPath`
- `POST /api/v1/projects/:projectId/material-maker/export-material` with `inputPath`, `outputDirectory`, and an allow-listed `target`
- `GET /api/v1/projects/:projectId/tracy/inspect` to inspect native C/C++ sources, CMake and Tracy instrumentation markers
- `POST /api/v1/projects/:projectId/tracy/generate-integration` to create a separate native profiling overlay without modifying existing project source files

The UI screen is available through the Editor navigation as **Open Source**. Its status is read from the API at runtime.

## What is genuinely integrated

- Six-tool metadata and license registry.
- Fixed-name executable discovery for five external applications.
- Bounded version probes for tools with known safe version arguments.
- Godot CLI adapter for project validation, headless import, one-frame headless run, and release export through a declared preset.
- Project-scoped Godot API route: `POST /api/v1/projects/:projectId/godot`; outcomes are written to local diagnostics.
- Godot adapter tests cover missing-runtime blocking, fixed CLI arguments, export preset validation, project/workspace boundaries, and process failure reporting.
- Blender adapter runs a fixed background Python export script with auto-execution disabled, exports `.blend` to `.glb`, refuses existing outputs, and validates the resulting GLB through the existing Khronos validator.
- Blender export is exposed through a project-scoped API route and the `blender-export-glb` Task Engine handler; outcomes are recorded in Diagnostics.
- Blender adapter tests cover missing-runtime blocking, safe CLI invocation, output validation, overwrite refusal, path/workspace boundaries, failed/missing output, output-junction rejection, atomic no-overwrite publication, and rejection of GLB output that fails the Khronos quality gate.
- Krita adapter uses the documented command-line export operation for `.kra` to PNG/JPEG/WebP/TIFF, refuses existing outputs, and checks the resulting raster file signature and size.
- Krita export is exposed through a project-scoped API route and the `krita-export-image` Task Engine handler; outcomes are recorded in Diagnostics.
- Krita adapter tests cover missing-runtime blocking, documented CLI arguments, output signature validation, overwrite refusal, path/workspace boundaries, failed/missing output, output-junction rejection, atomic no-overwrite publication, and non-zero PNG dimension checks.
- Material Maker adapter uses its documented batch-export CLI for project-local `.ptex` files, with allow-listed Godot/Blender/Unity/Unreal targets, isolated staging, bounded output-tree inspection, PNG/EXR header checks, target-artifact checks, and exclusive directory publication.
- Material Maker export is exposed through `POST /api/v1/projects/:projectId/material-maker/export-material` and Task Engine handler `material-maker-export`; blocked/failed exports are recorded in Diagnostics and fail the task.
- Blender, Krita and Material Maker successful exports now persist verified source/output asset versions and automatic lineage edges through both API routes and Task Engine handlers. Source content is snapshotted before execution and checked again afterward; changed source content blocks provenance registration.
- Godot `export` now records the project configuration as the source and the exported artifact as a derived asset. Godot `import` and `run` remain execution-only operations.
- UniversalAssetOrchestrator validates a bounded stage plan, executes Blender/Krita/Material Maker/Godot stages sequentially, persists stage-level outcomes, and stops/marks downstream stages skipped after the first failure or block. It is exposed through `POST /api/v1/projects/:projectId/assets/orchestrate` and Task Engine handler `universal-asset-pipeline`.
- Tracy native C/C++ profiling support includes a bounded project inspection adapter, generated `AstraTracy.hpp` wrapper and CMake overlay, API routes, Task Engine handlers `tracy-inspect-project` and `tracy-generate-integration`, and project-selecting Inspect/Generate controls on the Open Source Integrations screen.
- Tracy overlay defaults to on-demand collection, localhost-only networking, no LAN broadcast, and no executable/source code transfer. It is generated separately under `AstraGenerated/Tracy` and does not edit CMakeLists.txt or native source files.
- Local Playwright Core package detection and separate browser-availability reporting.
- Local API and UI integration.
- Unit and API tests for discovery, status semantics and unknown IDs.
- Machine-readable source provenance for all six requested tools plus the existing vendored Khronos Validator and OpenAIGamesDesigner integrations.
- Registry and Integrations UI expose source tag/commit, source-pin state, vendoring mode, runtime state, and license-review status separately.
- CycloneDX 1.6 SBOM generator emits a 79-component inventory; 71 notice-derived components are explicitly excluded as notice-only until actual code vendoring is confirmed.

## What is not yet integrated

- Source clones/binaries for the five external applications remain absent. All 8 root components now have verified full source commits. Krita 5.3.4.1 maps to source tree 6.0.4.1 through annotated tag v6.0.4.1 (tag object 094b41f405c69a1997b0ba14650c6df44383ee19; peeled commit bd6e8d061d2f0388c5b10278786cf0fe62e3135f).
- Real Krita runtime export on this machine: Krita is not installed. Adapter tests use an injected process runner and synthetic raster headers; they do not count as a real Krita export.
- Real Blender runtime export on this machine: Blender is not installed. Adapter tests use an injected process runner and stubbed validation; they do not count as Blender/Khronos end-to-end proof.
- Godot runtime execution on this machine: Godot is not installed, so import/run/export have not been executed against the real engine. Adapter tests use an injected process runner and do not count as engine end-to-end proof.
- Blender-to-GLB-to-Godot end-to-end transfer test. Blender and Godot are both absent on this machine, so no real-engine transfer is claimed.
- Krita real-runtime sprite/texture export workflow test. Current adapter exports a single raster image; sprite-sheet and layered-export workflows are not yet implemented.
- Real Material Maker export on this machine: Material Maker is not installed. Adapter tests use an injected process runner and synthetic texture/material outputs; no real material export is claimed.
- Material graph authoring/generation is not automated by Astra; the adapter exports existing `.ptex` projects only.
- Tracy Profiler is not installed on BLADE; no live capture, viewer connection, or native build with Tracy has been verified.
- Existing JavaScript game/runtime code is not instrumented by this native C/C++ Tracy adapter; continue using the existing JavaScript profiling/Playwright QA tooling for that runtime.
- Godot project creation and a real-engine import/run/export acceptance workflow.
- Real multi-tool runtime acceptance workflows (Blender → GLB → Godot, Krita export, Material Maker export) remain unverified because the external runtimes are not installed.

No software was downloaded or installed during this milestone. The five missing runtimes remain explicitly unavailable rather than represented as ready.

## Final verification — 2026-11-30

- Full repository regression suite before Tracy integration: 136 passed, 0 failed, 0 cancelled, 0 skipped.
- Tracy-focused adapter/API/registry suite: 11 passed, 0 failed.
- Final full repository regression suite after Tracy API and UI integration, before provenance/SBOM additions: 144 passed, 0 failed, 0 cancelled, 0 skipped (20.68 seconds test duration; 21.07 seconds process runtime).
- Final full repository regression suite after provenance, SBOM, registry, and UI additions: 147 passed, 0 failed, 0 cancelled, 0 skipped (23.72 seconds test duration).
- Initial focused provenance/SBOM/registry/browser UI suite: 6 passed, 0 failed, 0 skipped. The subsequent fail-closed source-pin regression test also passed in the final 147-test suite.
- SBOM generator output: Docs/SBOM.cdx.json; 79 components total. At the initial checkpoint 7 root commits were pinned; follow-up source-equivalence verification pinned Krita as the eighth root component.
- The generated file declares CycloneDX 1.6, but validation against the official CycloneDX JSON Schema has not yet been run. The generator rejects duplicate/invalid component IDs, malformed source SHAs, and sourcePinned=true without a full commit.
- Blender, Krita, and Material Maker task failures are surfaced as failed Task Engine runs with typed error codes and Diagnostics records; this is covered by API tests.
- Blender/Krita adapters include output-directory junction checks and exclusive hard-link publication; Material Maker uses bounded staged output and same-volume directory publication to avoid overwriting a concurrently created destination.
- Blender's final GLB publication is gated by the existing Khronos validator. Krita and Material Maker raster checks remain signature/header checks, not full image decoding.
- Tracy-focused adapter/API/registry suite: 11 passed, 0 failed; browser UI test also passed and exercises project selection, inspection, and overlay generation. JavaScript syntax checks passed for the Tracy adapter, API server, integration registry, and integrations screen.
- These results verify simulated adapter behavior and local API/task semantics only. They do not verify real Blender, Krita, Godot, Material Maker, or Tracy runtime execution.



## Source provenance and SBOM — 2026-11-30

- Added Integrations/open-source-provenance.json as the machine-readable provenance record for the six requested tools plus the existing Khronos Validator and OpenAIGamesDesigner vendored integrations.
- Resolved full 40-character tag commits for Godot 4.7.2-stable, Blender v5.1.2, Material Maker 1.8, Tracy v0.14.1, and Playwright v1.65.1; retained the previously pinned full source commits for Khronos glTF Validator and OpenAIGamesDesigner.
- Initial source discovery left Krita unpinned. Follow-up official release history pairs 5.3.4.1 with 6.0.4.1; the manifest records the v6.0.4.1 annotated tag object and its peeled full commit SHA.
- Krita's upstream license page declares GPL version 3, while its press page says version 3 or later. The selected release's exact SPDX only-versus-or-later qualifier is not yet independently established, so the manifest now uses a descriptive named license rather than asserting an unsupported SPDX expression. Individual source files and bundled dependencies still require review.
- Added Platform/Engines/open-source-sbom-generator.mjs; it emits CycloneDX 1.6 to Docs/SBOM.cdx.json.
- The generated BOM currently contains 79 components: 8 registered root components plus 71 unique entries derived from the OpenAIGamesDesigner third-party notice register. Those 71 are explicitly marked notice-only and excluded from the product dependency graph; this avoids claiming code is shipped when only notice records were confirmed.
- The registry now attaches source tag, annotated tag-object SHA when applicable, source-tree version, peeled commit SHA, pin status, vendoring mode, integration mode, release channel, and license-audit status independently of executable discovery.
- SBOM-focused tests cover CycloneDX structure, pinned versus unpinned source status, notice-only scope, invalid manifests, and rejection of a claimed source pin without a full 40-character commit.
- These changes do not install software, add external binaries, or claim live Godot/Blender/Krita/Material Maker/Tracy workflows.

## Asset identity and official SBOM schema — 2026-11-30

- AssetMetadataExtractor now streams SHA-256 in 1 MiB chunks, with a 1 GiB hard limit and before/after file identity checks.
- Every path component is checked with lstat; symbolic links and Windows directory junctions are rejected before the final asset is opened. realpath containment is also checked.
- The discovery registration API persists integrity.algorithm, integrity.digest, and integrity.verifiedDuringRead in asset metadata. Repeated unchanged scans are covered by API regression tests.
- Focused asset extractor tests pass 4/4 and the API persistence test passes 1/1; the API test verifies both unchanged scans and updated content hashes after an asset changes.
- CycloneDX 1.6 BOM was validated against the official JSON Schema with Ajv CLI; result valid, exit code 0. Ajv warned that iri-reference and idn-email formats were ignored; this limitation is recorded in Docs/SBOM_VALIDATION.md.
- Updated BOM generator to use the modern metadata.tools.components object, explicit CycloneDX component types, collision-resistant percent-encoded generic PURLs, and fail-closed duplicate bom-ref detection.
- The BOM was regenerated after these changes. It remains 79 components, with all 8 root source commits verified; Krita's desktop release version and source-tree version are recorded separately.
- Migration 009 now provides immutable per-asset content-version snapshots and project-scoped source-to-derived lineage records with cycle prevention. Content-addressable blob deduplication and automatic adapter-to-lineage wiring remain pending; there is still no end-to-end multi-tool conversion orchestrator.

## Asset versioning and lineage — 2026-11-30

- Added SQLite migration 009_asset_version_lineage.sql; schema version is now 9.
- asset_versions records immutable content snapshots keyed by per-asset version number and SHA-256. A-to-B-to-A changes produce three chronological versions; identical latest content does not create duplicate snapshots.
- asset_lineage links exact source and derived version IDs, including transformation, tool ID/version, metadata and timestamp. Composite foreign keys enforce project ownership.
- Lineage creation is transactional and idempotent; recursive CTE cycle detection prevents graph cycles; conflicting metadata for an existing edge is rejected.
- Added GET /api/v1/assets/versions, GET /api/v1/assets/lineage and POST /api/v1/assets/lineage.
- Direct asset creation rejects client-supplied integrity metadata; only verified server-side discovery can produce version records.
- Database backup/restore remains schema-version aware and migration tests verify upgrade from v6 through v9.
- Full repository suite after migration 009, lineage APIs, Krita source mapping, registry and UI provenance updates: 156 passed, 0 failed, 0 cancelled, 0 skipped (25.64 seconds test duration; 26.87 seconds process runtime).
- No adapter automatically creates lineage yet. Lineage metadata is caller-declared, not signed/attested by tool execution; the cross-tool orchestration transaction remains pending.

- Final CycloneDX validation is pinned to specification tag 1.6 commit 55343ba19dee1785acf1ce9191540d5fd7b590db; the schema and referenced SPDX/JSF SHA-256 checksums are recorded in Docs/SBOM_VALIDATION.md. The moving master branch was not used for the final validation.
- Follow-up Krita source mapping: official release history pairs desktop 5.3.4.1 with source 6.0.4.1; annotated tag object 094b41f405c69a1997b0ba14650c6df44383ee19 peels to commit bd6e8d061d2f0388c5b10278786cf0fe62e3135f. Registry, UI and regenerated SBOM distinguish binary version 5.3.4.1 from source version 6.0.4.1; all 8 root components are pinned.

## Final pinned-source and UI verification — 2026-11-30

- Official Krita release history pairs 5.3.4.1 with 6.0.4.1. The annotated v6.0.4.1 tag object 094b41f405c69a1997b0ba14650c6df44383ee19 peels to commit bd6e8d061d2f0388c5b10278786cf0fe62e3135f.
- Provenance manifest, registry, Integrations UI and SBOM now expose Krita binary version 5.3.4.1 separately from source version 6.0.4.1; tag object and peeled commit are both retained.
- Current provenance inventory: 8/8 root components have verified full source commits; Krita is no longer marked unpinned.
- Focused provenance/SBOM/registry/browser UI tests: 7 passed, 0 failed, 0 skipped.
- Pinned CycloneDX 1.6 schema validation passed again after SBOM regeneration; schema commit and all three schema checksums are recorded in SBOM_VALIDATION.md.
- Final full repository suite: 156 passed, 0 failed, 0 cancelled, 0 skipped (25.64 seconds test duration; 26.87 seconds process runtime).
- Krita runtime remains uninstalled because the host is below the official 4 GB minimum RAM requirement. Source pinning does not imply runtime installation or execution.

## Automatic lineage and Universal Asset Orchestrator — 2026-11-30

- Successful Blender, Krita, Material Maker and Godot export calls now persist SHA-256-verified source/output versions and automatic lineage edges. Both project API routes and Task Engine handlers use the same flow.
- Source files are hashed before execution and re-hashed after execution. A missing or changed source blocks lineage registration; failed/blocked adapter outputs are never registered as successful derived assets.
- Material Maker output packages create one lineage edge for every file returned by the validated output-tree inspection.
- Godot export creates a project.godot → exported artifact edge. Import and run do not create fabricated asset lineage.
- UniversalAssetOrchestrator is available through POST /api/v1/projects/:projectId/assets/orchestrate and Task Engine type universal-asset-pipeline. It validates plans before execution, preserves stage order, stops after the first failed/blocked stage, and records skipped downstream stages.
- Task Engine failure records now preserve bounded stage-level pipeline details for diagnosis.
- New adapter-lineage and orchestrator coverage added 7 tests. Final full repository suite: 163 passed, 0 failed, 0 cancelled, 0 skipped (28.0 seconds test duration; 29.16 seconds process runtime).
- Syntax checks passed for API server, asset extractor, Task Execution Engine and orchestrator. git diff --check passed with only Windows line-ending normalization warnings.
- No external runtime was installed. All new end-to-end integration tests use injected adapters and synthetic files; actual Blender/Krita/Material Maker/Godot runtime acceptance remains pending.
- Known boundary: verified asset upserts and lineage-edge creation are separate repository transactions. An edge-write failure leaves the independently verified assets discoverable but without the missing edge; no user/generated files are deleted as compensation.

## Atomic lineage and durable pipeline recovery — 2026-12-01

- Asset version snapshots and all source-to-output lineage edges for one adapter transformation are now committed atomically in one SQLite transaction. Invalid lineage metadata or any edge failure rolls back the corresponding asset rows and version snapshots as well.
- Migration 010 adds persistent pipeline run and stage journals, including stage order, lifecycle, attempts, results, errors and output SHA-256/size manifests.
- The orchestrator claims a run conditionally, preventing two executions from running the same run ID concurrently.
- Resume verifies each previously passed stage's output bytes against its recorded manifest before skipping it. Changed or missing outputs block all downstream stages; no automatic overwrite is attempted.
- Failed/blocked/skipped stages require explicit resume=true and retryFailed=true. Stages interrupted during external execution require manual reconciliation and are not automatically rerun.
- API startup marks stale running runs as blocked/interrupted and records a diagnostic. GET /api/v1/projects/:projectId/assets/pipelines/:runId exposes the journal; POST /api/v1/projects/:projectId/assets/orchestrate supports resume and retry flags.
- Focused tests: 17 passed, 0 failed. Full repository regression suite pending. External engine runtimes are still not installed; no real-engine run is claimed.

## Final regression verification — 2026-12-01

- Schema migration is now version 10. API backup, backup validation and Task Engine migration assertions were updated from 9 to 10.
- Full repository regression suite (sequential): 166 passed, 0 failed, 0 cancelled, 0 skipped; 63.96 seconds test duration / 65.13 seconds process runtime.
