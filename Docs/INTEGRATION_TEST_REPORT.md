# Integration Test Report — Open Source Toolchain Milestone

## Baseline before changes

- Full repository suite: 98 passed, 0 failed.
- Branch: `work/scene-transaction-engine-v4`.
- Baseline HEAD: `f047a687754e79d433acc9de939157e1a21c6c5c`.

## New coverage in this milestone

- Registry exposes exactly six requested tools and license metadata.
- Registry distinguishes a locally detected executable from a missing runtime.
- Detection uses fixed executable names and does not execute shell commands from input.
- Unknown integration identifiers return no match.
- Local API exposes integration status and details.
- Unknown API integration IDs return 404.
- Open Source UI screen is served through the existing local API.

## Runtime scan

On BLADE at 2026-11-30: Godot, Blender, Krita, Material Maker and Tracy were not detected. Playwright Core 1.65.1 was detected as vendored in the repository. Browser availability is reported separately by the API.

## Scope of this report

This report covers registry, local discovery, API, UI and regression validation only. It does not claim that the five missing applications are installed or that their complete production workflows have been integrated.

## Final verification after UI integration

- Node syntax checks: passed for the new registry, API server, Editor application and integrations screen.
- Open-source registry unit tests: 3 passed.
- Open-source integration API tests: 1 passed.
- Browser UI integration test: 1 passed; Edge launched through the existing Playwright Core runtime, the Open Source navigation was clicked, and all six tool cards rendered from live API data.
- Full repository suite: 103 passed, 0 failed, 0 skipped.
- Runtime scan: 5 external tools not detected; Playwright Core 1.65.1 ready and compatible browser detected.


## Godot adapter milestone — 2026-11-30

- Added `Platform/Engines/godot-engine-adapter.mjs` with project boundary validation and fixed-argument headless import, one-frame run, and release export operations.
- Added `POST /api/v1/projects/:projectId/godot`; project-scoped outcomes are written to local diagnostics.
- Export requires a declared preset and confines the destination to the canonical project directory, including a resolved-parent check against symbolic-link escapes.
- Adapter tests: 5 passed. API dispatch test: 1 passed. Registry regression tests: 3 passed.
- Full repository suite after the adapter/API changes: 109 passed, 0 failed, 0 cancelled, 0 skipped.
- `node --check Platform/Api/server.mjs`: passed.
- Godot runtime remains not detected on BLADE. CLI execution was tested with an injected process runner; no real Godot import, game run, or export is claimed.
- No software was downloaded or installed. No commit, push, or merge was performed.


## Blender adapter milestone — 2026-11-30

- Added `Platform/Engines/blender-engine-adapter.mjs` for local `.blend` to `.glb` export using Blender background mode and a fixed temporary Python script with `--disable-autoexec`.
- Input and output paths are project-relative, bounded, extension-checked, and protected against traversal and symbolic-link escapes. Existing output files are never overwritten.
- Export output is passed to the existing `ModelAssetInspector.validateGltf` Khronos validation path before it can pass the adapter quality gate.
- Added `POST /api/v1/projects/:projectId/blender/export-glb` and Task Engine handler `blender-export-glb`; results are recorded in Diagnostics.
- Blender adapter tests: 5 passed. Blender API dispatch test: 1 passed. Godot regression tests: 6 passed.
- Targeted syntax and test checks passed. Full repository suite after Blender adapter/API/task integration: 115 passed, 0 failed, 0 cancelled, 0 skipped (25.22 seconds).
- Blender runtime remains not detected on BLADE. Tests use an injected process runner and a stubbed validator; no actual Blender export or real Khronos validation of Blender output is claimed.
- No software was downloaded or installed. No commit, push, or merge was performed.


## Krita adapter milestone — 2026-11-30

- Added `Platform/Engines/krita-engine-adapter.mjs` for project-scoped `.kra` raster export to PNG, JPEG, WebP and TIFF using Krita's documented CLI sequence.
- Exported files are checked for regular-file status, bounded size and matching raster magic bytes; existing files are never overwritten.
- Added `POST /api/v1/projects/:projectId/krita/export-image` and Task Engine handler `krita-export-image`; outcomes are recorded in Diagnostics.
- Krita adapter tests: 5 passed. Krita API dispatch test: 1 passed. Blender adapter/API tests: 6 passed.
- Full repository suite after Krita adapter/API/task integration: 121 passed, 0 failed, 0 cancelled, 0 skipped (21.07 seconds).
- Krita runtime remains not detected on BLADE. Tests use an injected process runner and synthetic raster headers; no actual Krita export is claimed.
- No software was downloaded or installed. No commit, push, or merge was performed.


## Final security and regression verification — 2026-11-30

- Focused Blender/Krita/Material Maker adapter and API suite: 27 passed, 0 failed (18 Blender/Krita; 9 Material Maker).
- Full repository suite after Material Maker adapter/API/Task Engine integration: 136 passed, 0 failed, 0 cancelled, 0 skipped (24.42 seconds test duration; 25.27 seconds process runtime).
- Syntax checks passed for `Platform/Engines/blender-engine-adapter.mjs`, `Platform/Engines/krita-engine-adapter.mjs`, `Platform/Engines/material-maker-engine-adapter.mjs`, and `Platform/Api/server.mjs`.
- `git diff --check` completed without whitespace errors. Git emitted only Windows LF-to-CRLF normalization warnings for existing and modified text files.
- Blender/Krita/Material Maker API tests verify blocked-runtime responses, failed Task Engine lifecycle, typed error codes, and Diagnostics entries. Adapter tests cover output-junction rejection, atomic no-overwrite publication, Blender's Khronos quality gate, and Material Maker's bounded target-specific output package.
- Current branch: `work/scene-transaction-engine-v4`. Observed HEAD: `f047a687754e79d433acc9de939157e1a21c6c5c`.
- Working tree remains intentionally uncommitted and contains extensive pre-existing and newly added changes. No branch switch, commit, push, merge, reset, or cleanup was performed.
- Real Blender, Krita, Material Maker, and Tracy executable workflows remain unverified because none of those runtimes is installed. At that earlier checkpoint, source pins and SBOM generation were not yet completed; see the later provenance/SBOM verification section below.


## Tracy native profiling integration — 2026-11-30

- Added `Platform/Engines/tracy-profiler-adapter.mjs` for bounded native C/C++ project inspection and safe generation of an optional Tracy integration overlay.
- Generated overlay files are `AstraTracy.hpp`, `tracy-integration.cmake`, `README.md`, and `integration-manifest.json` under `AstraGenerated/Tracy`. Existing CMakeLists.txt and source files are not modified.
- Added project APIs `GET /api/v1/projects/:projectId/tracy/inspect` and `POST /api/v1/projects/:projectId/tracy/generate-integration`.
- Added Task Engine handlers `tracy-inspect-project` and `tracy-generate-integration`, with Diagnostics records.
- The generated CMake overlay links the official `Tracy::TracyClient` target and defaults to on-demand profiling, localhost-only access, no broadcast discovery, and no code transfer.
- Tracy adapter/API/registry focused suite: 11 passed, 0 failed. The browser UI test also passed and exercises project selection, inspection, and overlay generation. New Tracy adapter and API tests: 8 passed, 0 failed.
- Full repository suite after Tracy API and UI integration, before the provenance/SBOM additions: 144 passed, 0 failed, 0 cancelled, 0 skipped (20.68 seconds test duration; 21.07 seconds process runtime).
- Syntax checks passed for `Platform/Engines/tracy-profiler-adapter.mjs`, `Platform/Engines/open-source-integration-registry.mjs`, and `Platform/Api/server.mjs`.
- `git diff --check` passed with only existing Windows LF-to-CRLF normalization warnings.
- Tracy Profiler is not installed on BLADE. No real C++ build, Tracy client connection, capture, or viewer analysis is claimed. The current Astra JavaScript runtime is not instrumented by this native adapter.
- Branch remains `work/scene-transaction-engine-v4`; HEAD remains `f047a687754e79d433acc9de939157e1a21c6c5c`. No commit, push, merge, reset, or branch switch was performed.


## Provenance/SBOM verification — 2026-11-30

- Provenance manifest: 8 root components; 7 source commits verified at 40 characters. Krita 5.3.4.1 release version is recorded, but its sourceCommit remains null.
- Generated CycloneDX 1.6 inventory: 79 components (8 registered root components + 71 unique third-party notice-only entries).
- Notice-only entries are excluded from the product dependency graph; the register's 105 license records are not treated as proof that all referenced code is vendored.
- Focused provenance/SBOM/registry/UI tests: 6 passed, 0 failed, 0 skipped. The subsequent fail-closed source-pin regression test also passed in the final 147-test suite.
- Full repository suite at the provenance/SBOM checkpoint before asset identity: 147 passed, 0 failed, 0 cancelled, 0 skipped (23.72 seconds test duration).
- Syntax checks passed for the SBOM generator, integration registry, and Integrations UI screen. Git diff check passed with only Windows line-ending normalization warnings.
- At this intermediate provenance/SBOM checkpoint, official schema validation had not yet been run. It was subsequently completed and is recorded in the Final asset-identity regression section below.
- No external software or binaries were installed/downloaded. No live external-tool workflow is claimed.

- SBOM generator now validates provenance records before writing: duplicate IDs, malformed source commits, invalid repository URLs, and sourcePinned=true without a full 40-character commit are rejected. A regression test covers the false-pin case.
- Krita host constraint is now included in the provenance manifest, SBOM, registry response, and Integrations UI: the official download page lists 4 GB minimum RAM, while BLADE has approximately 3.63 GiB available.

## Final asset-identity regression — 2026-11-30

- Full repository suite after SHA-256 ingestion and SBOM updates, before migration 009 asset version/lineage work: 152 passed, 0 failed, 0 cancelled, 0 skipped (22.995 seconds test duration; 24.26 seconds process runtime).
- Syntax checks passed for AssetMetadataExtractor, SBOM generator, API server, and Integrations UI.
- git diff --check passed; only expected LF-to-CRLF working-copy normalization warnings were emitted.
- Official CycloneDX 1.6 schema validation passed with Ajv CLI (exit code 0); format warnings for iri-reference and idn-email are disclosed in SBOM_VALIDATION.md.
- Source tag refs for Godot, Blender, Material Maker, Tracy and Playwright were rechecked without --refs; no peeled ^{} lines were returned, confirming these are lightweight tags whose ref SHA is the commit SHA. Krita's source tag was subsequently corrected to v6.0.4.1 after checking the official release history; the final tag object and peeled commit are recorded below.
- Krita's license is recorded descriptively rather than as a precise SPDX expression because the exact only-versus-or-later qualifier is unresolved. At the first source-mapping checkpoint, 5.3.4.1 was mapped to v6.0.4. A subsequent release-history check corrected the final source mapping to v6.0.4.1, documented in the Final pinned-source and UI verification section.
- Branch remains work/scene-transaction-engine-v4; HEAD remains f047a687754e79d433acc9de939157e1a21c6c5c; staged file count is zero.

## Final asset-version/lineage regression — 2026-11-30

- Database migration 009 creates asset_versions and asset_lineage with project-scoped composite foreign keys, cascade behavior, hash constraints, unique version numbering, and indexed lineage lookups.
- AssetRepository creates version snapshots only from verified SHA-256 metadata, preserves A-to-B-to-A transitions, and commits versions with discovery upserts in one transaction.
- Lineage API and repository reject invalid paths, unsupported tool IDs, missing verified versions, cross-project links, self-links, directed cycles, and conflicting metadata. Duplicate equivalent lineage edges are idempotent.
- Added tests for canonical metadata key ordering, version transitions, exact source/derived hash binding, idempotency, cycle prevention, cross-project foreign-key enforcement, and client-forged hash rejection.
- Database upgrade, backup, and task-engine schema assertions updated to schema version 9.
- Full repository suite before the final Krita source-equivalence mapping and UI provenance display: 156 passed, 0 failed, 0 cancelled, 0 skipped (28.24 seconds test duration; 29.34 seconds process runtime).
- Syntax checks passed for the asset metadata extractor, domain repositories, API server, and SBOM generator. git diff --check passed with only expected Windows LF-to-CRLF normalization warnings.
- The official CycloneDX 1.6 schema validation remains valid (exit code 0), with ignored iri-reference/idn-email format warnings disclosed in SBOM_VALIDATION.md. Final validation uses pinned specification tag 1.6 commit 55343ba19dee1785acf1ce9191540d5fd7b590db.
- Branch: work/scene-transaction-engine-v4. HEAD remains f047a687754e79d433acc9de939157e1a21c6c5c. No files staged; no commit, push, merge, reset, clean, or branch switch.

- Final SBOM validation used the pinned CycloneDX specification tag 1.6 commit 55343ba19dee1785acf1ce9191540d5fd7b590db; schema and referenced SPDX/JSF schema SHA-256 values are recorded in SBOM_VALIDATION.md.

## Final pinned-source and UI verification — 2026-11-30

- Official Krita release history pairs desktop 5.3.4.1 with source 6.0.4.1. The annotated v6.0.4.1 tag object 094b41f405c69a1997b0ba14650c6df44383ee19 peels to commit bd6e8d061d2f0388c5b10278786cf0fe62e3135f.
- Provenance manifest, registry, Integrations UI and SBOM now expose Krita binary version 5.3.4.1 separately from source version 6.0.4.1; tag object and peeled commit are both retained.
- Current provenance inventory: 8/8 root components have verified full source commits; Krita is no longer marked unpinned.
- Focused provenance/SBOM/registry/browser UI tests: 7 passed, 0 failed, 0 skipped.
- Pinned CycloneDX 1.6 schema validation passed again after SBOM regeneration; schema commit and all three schema checksums are recorded in SBOM_VALIDATION.md.
- Final full repository suite: 156 passed, 0 failed, 0 cancelled, 0 skipped (25.64 seconds test duration; 26.87 seconds process runtime).
- Krita runtime remains uninstalled because the host is below the official 4 GB minimum RAM requirement. Source pinning does not imply runtime installation or execution.

## Adapter lineage and Universal Asset Orchestrator — 2026-11-30

- Added automatic adapter-to-asset registration for Blender, Krita, Material Maker and Godot export operations. The integration records verified source/output SHA-256 versions and source-to-derived lineage edges through both API and Task Engine paths.
- Source snapshots are captured before external execution and compared with a second verified hash after execution. A changed source blocks lineage registration.
- Material Maker registers each emitted output file separately. Godot import/run are not misrepresented as asset exports.
- Added UniversalAssetOrchestrator with complete-plan preflight validation, sequential stage execution, stage-level pass/fail/blocked/skipped outcomes, stop-on-failure behavior, and Task Engine persistence of partial-failure details.
- Added POST /api/v1/projects/:projectId/assets/orchestrate and universal-asset-pipeline Task Engine task type.
- New integration tests cover four adapter families, per-file Material Maker lineage, task/API invocation, blocked exports, source mutation, dependency ordering, plan validation, and downstream skip behavior.
- Focused new suite: 7 passed, 0 failed. Full repository suite: 163 passed, 0 failed, 0 cancelled, 0 skipped (28.0 seconds test duration; 29.16 seconds process runtime).
- Syntax checks passed for API server, asset metadata extractor, Task Execution Engine and Universal Asset Orchestrator. git diff --check passed; only expected Windows LF-to-CRLF normalization warnings were emitted.
- All adapter and orchestrator tests use injected adapters and synthetic outputs. Real Blender, Krita, Material Maker and Godot runtimes remain absent; no real external-engine workflow is claimed.
- Asset version registration and lineage-edge insertion are currently separate transactions. On lineage failure, verified asset versions remain discoverable but may not have an edge; no generated output is automatically deleted.
- Branch remains work/scene-transaction-engine-v4; HEAD remains f047a687754e79d433acc9de939157e1a21c6c5c. No files were staged and no commit, push, merge, reset, clean, or branch switch was performed.

## Atomic lineage and durable recovery — 2026-12-01

- Refactored AssetRepository internals to support one outer transaction and added recordTransformationAtomic. Source/output asset registration, version snapshots and all lineage edges now succeed or roll back together.
- Added migration 010 for persistent asset pipeline runs and stage records.
- Added run-level conditional claims, durable stage transitions, attempt counts and output hash manifests.
- Resume skips previously passed stages only when output SHA-256 and byte size still match. Changed/missing outputs stop the pipeline; failed stages require explicit retry confirmation; interrupted stages are blocked for manual reconciliation.
- Added pipeline status retrieval endpoint and API resume/retry flags.
- Focused test command covered asset-pipeline-journal, asset-lineage, universal-asset-orchestrator, database and adapter-lineage integration: 17 passed, 0 failed, 0 skipped. Full repository suite pending.
- Syntax checks for API server, domain repositories and UniversalAssetOrchestrator passed. git diff --check passed (Git emits existing Windows LF-to-CRLF normalization warnings).
- Runtime adapters remain injected in tests; Blender, Krita, Material Maker and Godot are not installed on BLADE.

## Final full-suite result — 2026-12-01

- Corrected three stale schema-version assertions after migration 010 raised the database schema version from 9 to 10.
- Re-ran the complete suite sequentially with node --test --test-concurrency=1 Tests/*.test.mjs.
- Final result: 166 passed, 0 failed, 0 cancelled, 0 skipped; 63.96 seconds test duration and 65.13 seconds process runtime.


## Binary GLB acceptance fixture — 2026-12-01

- Added `Tests/gltf-real-binary-acceptance.test.mjs`, which constructs a standards-shaped binary GLB 2.0 containing a triangle mesh, aligned JSON/BIN chunks, buffer views, and accessors.
- The fixture is validated by the vendored Khronos validator both directly and through `ModelAssetInspector.validateGltf` using a project-local file on disk.
- Focused regression command covered GLB acceptance, Khronos API/engine, model inspection, Blender adapter, adapter lineage integration, and durable orchestration: 32 passed, 0 failed, 0 skipped.
- The full suite was started sequentially but deliberately terminated after host free RAM fell to approximately 0.01 GB while the browser-game API test was running. No post-change full-suite pass is claimed. The previous 166-test full-suite result remains the last completed full-suite baseline.
- This proves the Khronos validation path accepts a real binary GLB fixture; it does not prove Blender runtime export or a real Blender-to-Godot execution. External runtimes remain uninstalled.


## PNG and OpenEXR integrity gates — 2026-12-01

- Added a bounded streaming PNG validator shared by Krita and Material Maker. It validates signature, IHDR fields and dimensions, chunk boundaries/order, per-chunk CRC-32, non-empty contiguous IDAT, and terminal IEND with no trailing bytes.
- Krita and Material Maker now reject truncated PNG files and CRC-corrupt chunks before publishing output. Krita returns validated dimensions; Material Maker includes per-texture validation metadata.
- Added OpenEXR scanline structural validation for Material Maker: required typed attributes, channel list, data window, compression, line order, scanline offset table, and each scanline chunk boundary. Tiled, deep, and multipart EXR variants are deliberately rejected pending dedicated validators for those layouts.
- Added reusable valid PNG and OpenEXR test fixtures. Focused Krita + Material Maker adapter tests: 20 passed, 0 failed, 0 skipped.
- This remains artifact-format validation with injected external process runners. Krita and Material Maker runtimes have not been installed or executed on BLADE.


## Combined artifact acceptance regression — 2026-12-01

- Re-ran the combined focused suite after final adapter, validator, and fixture changes: 30 passed, 0 failed, 0 cancelled, 0 skipped.
- The command covered Krita PNG export, Material Maker PNG and OpenEXR validation, adapter-to-lineage integration, durable pipeline orchestration/resume, and real binary GLB/Khronos acceptance.
- Syntax checks passed for both new validators, both modified adapters, and both binary test-fixture helpers.
- `git diff --check` passed. Existing LF-to-CRLF normalization warnings remain non-fatal.
- Full repository suite has not been rerun because BLADE has only about 0.07 GiB free RAM; the last completed full-suite result remains 166/166 from before these additions.
- No engine runtime was installed or executed. No files were staged, and no commit/push/merge was performed.


## OpenEXR scanline boundary hardening — 2026-12-01

- Strengthened `exr-integrity-validator.mjs` to reject overlapping scanline chunk ranges after validating each offset and chunk header.
- Added Material Maker negative cases for out-of-bounds and duplicate offsets, overlapping chunk ranges, missing required compression metadata, tiled EXR flags, and truncated chunk payloads. Each case asserts that the failed artifact is not published.
- `node --check Platform/Engines/exr-integrity-validator.mjs`: passed. Material Maker adapter test file: 12 passed, 0 failed, 0 cancelled, 0 skipped. `git diff --check`: passed apart from expected LF-to-CRLF warnings.
- This is structural validation only, not decompression or pixel-sample verification. The positive EXR fixture is uncompressed scanline format; other compression variants still require dedicated fixtures/spec verification.
- The complete repository suite remains unrerun because of constrained host memory. No external tool runtime was installed or executed; no files were staged or committed.


## PNG chunk-order and critical-chunk hardening — 2026-12-01

- PNG integrity validation now rejects unknown critical chunks, lowercase reserved-bit violations, dimensions above the PNG 31-bit maximum, non-contiguous IDAT chunks, malformed IEND and trailing data after IEND.
- Added adapter-level rejection tests proving malformed Krita outputs are not published. Existing Material Maker PNG and OpenEXR negative cases remain green.
- Sequential Krita + Material Maker adapter regression: 22 passed, 0 failed, 0 cancelled, 0 skipped. PNG validator and fixture syntax checks passed; `git diff --check` passed with only expected LF-to-CRLF warnings.
- The validator checks PNG chunk structure and CRC integrity, not zlib decompression or decoded pixel correctness.


## Godot export path hardening — 2026-12-01

- Replaced recursive creation of the export parent with component-by-component lstat/realpath checks rooted at the canonical project directory. Existing symlinks/junctions and non-directory path components are rejected before creating the next directory.
- Added a regression test for an output junction to an external directory, including assertions that the process runner is never invoked and no outside directory is created.
- Test execution and syntax verification are pending: free RAM on BLADE fell to approximately 0.029 GiB, so the test command was safely skipped. The change is not reported as passing until it is executed.
- Residual limitation: path checks are not a fully race-free OS-level no-follow handle strategy; a concurrent filesystem attacker could still race path components between checks and use.


## PNG structural edge-case hardening — 2026-12-01

- Extended PNG validation for unknown critical chunks, invalid reserved chunk-name bits, and PNG dimension bounds.
- Added Krita test cases for non-contiguous IDAT chunks, unknown critical chunks, malformed IEND length, and trailing bytes.
- Syntax checks passed for the PNG validator, fixture helper, and Krita adapter test file.
- The new PNG edge-case tests were not run because BLADE free RAM fell to approximately 0.025 GiB. The earlier focused test results do not include these newest changes.
- No external runtime was installed or executed; no files were staged or committed.


## OpenEXR compression-layout regression — pending execution

The scanline chunk-size table was corrected for B44 and B44A after checking the official OpenEXR file-layout specification. The fixture builder and a focused regression test now cover compression codes 0–9, including boundary heights that require two chunks. These fixtures validate offset-table sizing, chunk y coordinates and container boundaries only; they do not decode or validate compressed pixel payloads.

**Status: NOT RUN.** BLADE had 25.65 MiB free physical memory during this change, so neither syntax checks nor tests were started. Run the Material Maker adapter test file sequentially when memory is adequate. The previous 12/12 Material Maker result predates this new regression test and does not cover these edits.


## PNG palette and raw chunk-type validation — pending execution

The validator now checks raw ASCII chunk-type bytes, PLTE ordering and shape, palette restrictions for grayscale formats, and mandatory/bounded palettes for indexed-color formats. This is an implementation update only; no new PNG regression fixtures were executed and syntax checks were deferred because the host remained critically low on memory. Do not count this as verified until the focused Krita and Material Maker test files pass.


## Additional OpenEXR and PNG conformance cases — pending execution

OpenEXR coverage was extended from compression codes 0–9 to codes 0–11, including HTJ2K256 (256 lines/block) and HTJ2K32 (32 lines/block). PNG validation now permits zero-length IDAT chunks as required by the W3C PNG Third Edition; a Krita adapter test verifies an empty IDAT between contiguous IDAT chunks. These new/changed tests have not been executed yet. Run focused tests sequentially only after the host has adequate memory.


## Verification update — 2026-12-01

- Material Maker adapter: 13 passed, 0 failed, including OpenEXR compression codes 0–11 and malformed scanline cases.
- Krita adapter: 12 passed, 0 failed, including zero-length contiguous IDAT chunks and PNG palette rules.
- Focused adapter total: 25 passed, 0 failed.
- JavaScript syntax checks and git diff --check: passed.
- Full repository suite: not run. Real editor runtimes: not installed or executed. This report does not claim end-to-end runtime acceptance.



## OpenEXR DECREASING_Y and dimension-bound correction — 2026-12-01

- Verified against the official OpenEXR file-layout documentation: scanline offset-table entries are indexed in increasing Y order, while the physical scanline chunks may be written in decreasing Y order when lineOrder is DECREASING_Y.
- Updated the EXR fixture builder to generate multi-scanline ZIP chunks in reverse physical order while preserving increasing-Y offset-table indexing.
- Added a regression using ZIP compression, a 17-line data window and two chunks. It asserts that physical offsets descend in the offset table while the referenced chunk Y values remain [0, 16].
- Removed the incorrect limit that rejected any image height above 1,000,000 scanlines even when compression reduces the actual chunk count. The real resource bound remains on computed scanline chunk count (1,000,000 maximum), which also bounds the offset-table allocation.
- Material Maker adapter regression: 14 passed, 0 failed, 0 cancelled, 0 skipped. Syntax checks for the EXR fixture and Material Maker test passed.
- Validation is still structural: compressed payloads are not decompressed, and synthetic fixtures do not prove compatibility with real EXR encoders or pixel decoding. Tiled, deep and multipart remain unsupported by this validator.
- No external runtime was installed or executed. No files were staged or committed.
