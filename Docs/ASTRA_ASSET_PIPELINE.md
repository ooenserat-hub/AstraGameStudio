# Astra Universal Asset Pipeline

## Verified ingestion pipeline

The current ingestion path is implemented and exercised through the local API:

1. POST /api/v1/discovery/scan discovers project-contained files.
2. POST /api/v1/discovery/register extracts metadata for each discovered asset.
3. AssetMetadataExtractor calculates a streaming SHA-256 content digest in 1 MiB chunks, without loading the entire asset into memory.
4. The extractor rejects absolute paths, dot segments, symbolic links and directory junctions at every path component, non-file final entries, and paths whose resolved target escapes the project.
5. It compares file identity, size, modification time and change time before and after hashing. If the file changes during the read, extraction fails closed.
6. glTF/GLB files pass through the Khronos validator and project-bounded external-resource resolver before registration.
7. Only after the extraction loop completes are accepted records committed through AssetRepository.upsertDiscovered, which performs the batch upsert and version snapshot in a SQLite transaction.

Metadata stores sizeBytes, modifiedAt, mimeType, extension, integrity.algorithm = sha256, integrity.digest, and integrity.verifiedDuringRead = true.
The extractor rejects files larger than 1 GiB rather than silently skipping their hash.

## Immutable content-version history

Database schema version 9 (migration 009) adds asset_versions. Every verified discovery registration records a snapshot when an asset's current SHA-256 differs from its latest recorded version.
- Each version stores project ID, asset ID, monotonically increasing per-asset version number, SHA-256, byte size, metadata snapshot, and observation time.
- An unchanged latest digest does not create a new version.
- A content transition A → B → A creates versions 1, 2, and 3. Reverting to an earlier digest is still a new observed version.
- The version insert and asset metadata upsert share one SQLite transaction. A failed version insert rolls back the asset update.
- A digest is accepted for history only when it is lowercase 64-character SHA-256 and verifiedDuringRead is true.
- Direct POST /api/v1/assets rejects client-supplied integrity metadata. Only the server-side discovery extractor may assign verified integrity.

GET /api/v1/assets/versions?projectId=...&relativePath=... returns the immutable version snapshots for one project asset.

## Source-to-derived lineage

Migration 009 also adds asset_lineage. Each edge connects exact source and derived asset-version IDs, not just mutable file paths. It records transformation ID, tool ID, tool version, metadata, and creation time.

API:
- POST /api/v1/assets/lineage — records an edge only when both source and derived assets already have verified content versions.
- GET /api/v1/assets/lineage?projectId=... — lists the project's lineage edges.

Safety and consistency rules:
- Both paths must be distinct, project-relative paths; traversal, absolute paths, drive-qualified paths, and empty path segments are rejected.
- Source and derived versions must belong to the same project; composite foreign keys enforce project scoping.
- A recursive CTE rejects edges that would create a directed cycle in the version graph.
- Duplicate edges with the same source version, derived version, transformation, tool ID, and tool version are idempotent.
- Re-submitting an identical edge with different metadata is rejected as a conflict rather than silently discarding evidence.
- Metadata key ordering is canonicalized so semantically identical JSON objects do not create false conflicts.
- Lineage tool identity and transformation details are supplied by the trusted local adapter integration; they are not yet signed or cryptographically attested by the external executable.
- Tool IDs use a stable lowercase identifier; tool versions are preserved separately.
- Asset/project deletion cascades through its version and lineage records. This lifecycle is explicit and should be considered before deleting projects.

## Failure and transaction semantics

- A metadata extraction error aborts registration before the database upsert starts.
- A glTF validation failure rejects that individual model from registration, records the quality-gate failure, and allows other successfully extracted assets to be registered.
- The accepted metadata batch and corresponding version snapshots are committed atomically. A database error rolls back the batch.
- Adapter source/output snapshots are extracted before repository writes. A source digest change between pre-run and post-run checks prevents lineage registration.
- Asset version upserts and individual lineage-edge inserts currently use separate repository transactions; if lineage insertion fails after asset registration, the verified asset versions remain discoverable without a lineage edge. No generated output is automatically deleted during compensation.
- The source asset is never rewritten or deleted by discovery/registration.
- Repeat scans with unchanged content and metadata are reported as unchanged; changed content creates a new immutable version.

## Tests

- SHA-256 matches an independently calculated digest for a known byte sequence.
- Repeated extraction produces the same content digest.
- Traversal, absolute paths, dot segments, extension drift and incomplete discovery metadata are rejected.
- A Windows directory junction to an outside folder is rejected before the asset is opened.
- API registration persists verified digests, reports unchanged records on repeat scan, and creates a new digest after content changes.
- A-to-B-to-A content transitions create three chronological version snapshots.
- Lineage binds exact version hashes, survives later source updates, and is idempotent for identical metadata.
- Adapter integration tests cover Blender/Krita/Material Maker/Godot API exports, Task Engine dispatch, per-output Material Maker lineage, blocked exports, and source mutation during execution.
- Orchestrator tests cover ordered Blender-to-Godot execution, full-plan preflight validation, stop-on-failure behavior, skipped downstream stages, API invocation, Task Engine persistence, and retained partial-failure details.
- Cyclic lineage, conflicting metadata, uppercase tool IDs, traversal paths, and forged client integrity metadata are rejected.
- Database migration and backup tests verify schema version 9 and upgrade compatibility from a v6 database.

## Important boundaries

A SHA-256 digest identifies the bytes observed during one verified read. It is not a content-addressable blob store; identical bytes at different paths are not deduplicated.
Blender, Krita, Material Maker and Godot export operations now automatically register verified source/output snapshots and lineage edges through both project API routes and Task Engine handlers. The source is hashed before tool execution and re-hashed after execution; a changed or missing source blocks provenance registration. Material Maker creates one edge per emitted file. Godot import/run are execution stages, not derived-asset exports, and therefore do not create lineage edges.

UniversalAssetOrchestrator now validates the complete stage plan before execution, runs supported stages sequentially, records stage-level outcomes, stops after the first failed/blocked stage, and marks downstream stages skipped. It is exposed through POST /api/v1/projects/:projectId/assets/orchestrate and the universal-asset-pipeline Task Engine handler. Failed Task Engine runs retain the stage-level pipeline result in task and agent-run failure details.

External conversion adapters remain separate operations:
- Blender: .blend to staged .glb, followed by Khronos validation and no-overwrite publication.
- Krita: .kra to a staged raster export with format-signature checks.
- Material Maker: .ptex to a bounded staged engine-target package.
- Godot: project import/export operations through its own adapter.
- Tracy: native C/C++ instrumentation overlay only.
- Playwright: browser gameplay QA and evidence.

The applications are not installed on BLADE, so no live cross-tool conversion workflow is claimed.

## Canonical 3D exchange

glTF 2.0/GLB remains the canonical interchange format for supported 3D assets where it preserves the required scene data. Every conversion must produce a new derived artifact; source files remain intact. The next milestone is real-runtime acceptance testing (Blender → Khronos GLB validation → Godot import, Krita raster export, Material Maker target export), followed by stronger retry/compensation semantics and a durable per-stage execution journal.

## Adapter lineage and orchestration — 2026-11-30

- Blender, Krita, Material Maker and Godot export flows now capture a verified source snapshot before execution, re-hash the source after execution, and refuse lineage registration if the source changed or the source snapshot is missing.
- Successful outputs are independently hashed through AssetMetadataExtractor, registered as immutable asset versions, and connected to the source version through asset_lineage.
- Material Maker registers every emitted file as a separate derived asset with its own source-to-output edge.
- Godot export records project.godot → exported artifact. Godot import/run stages are execution-only and do not invent derived artifacts.
- API routes and Task Engine handlers share the same registration behavior.
- UniversalAssetOrchestrator supports bounded Blender/Krita/Material Maker/Godot stage plans, preflights the whole plan, executes sequentially, records per-stage states, stops after failure/block, and marks downstream stages skipped.
- Added POST /api/v1/projects/:projectId/assets/orchestrate and Task Engine task type universal-asset-pipeline. Failed task results retain the pipeline's stage-level failure evidence.
- Full repository regression suite: 163 passed, 0 failed, 0 cancelled, 0 skipped (28.0 seconds test duration; 29.16 seconds process runtime).
- Syntax checks passed for API server, asset metadata extractor, Task Execution Engine and Universal Asset Orchestrator. git diff --check passed; Git reported only expected Windows LF-to-CRLF normalization warnings.
- Tests use injected adapters and synthetic outputs. Blender, Krita, Material Maker and Godot runtimes remain uninstalled; no real cross-tool runtime workflow is claimed.
- Asset upserts and lineage-edge inserts currently use separate repository transactions. If an edge insert fails after asset registration, verified asset versions remain visible without an edge; generated outputs are not automatically deleted.

## Atomic lineage + durable recovery journal — 2026-12-01

- AssetRepository.recordTransformationAtomic now writes source/output asset rows, SHA-256 version snapshots, and every derived lineage edge inside one SQLite BEGIN IMMEDIATE transaction. Any validation, FK, cycle, or metadata conflict rolls the entire transformation back. Existing standalone upsertDiscovered and recordLineage methods retain their own transaction wrappers.
- Migration 010_asset_pipeline_recovery.sql adds asset_pipeline_runs and asset_pipeline_stages with project/run foreign keys, constrained lifecycle states, ordered stage identities, attempt counts, JSON result/error snapshots, and output SHA-256 manifests.
- UniversalAssetOrchestrator persists each stage transition before moving forward. It claims a run conditionally to prevent concurrent execution of the same run ID.
- Completed stages are skipped during resume only after their recorded output paths are re-read and their SHA-256 and byte sizes match the durable manifest. Missing or changed outputs block the run; the orchestrator never silently overwrites or regenerates them.
- Failed/blocked/skipped stages require resume=true and retryFailed=true before another attempt. Interrupted stages are marked for manual reconciliation and are never automatically replayed because an external process may have created a partial output before the crash.
- On API startup, any run left in running state is converted to blocked and its in-flight stages to interrupted. A diagnostic is emitted for recovery-required runs.
- GET /api/v1/projects/:projectId/assets/pipelines/:runId returns durable run/stage state. POST /api/v1/projects/:projectId/assets/orchestrate accepts runId, resume, and retryFailed.
- Tests cover atomic rollback, migration from v6 through v10, run claims, durable stage manifests, interrupted-stage recovery, resume without repeating successful stages, and tamper detection.
- The full repository suite is still to be rerun after this change. Focused recovery/lineage/database suite: 17 passed, 0 failed. Syntax checks and git diff --check passed.
- Real external runtimes remain uninstalled; integration tests continue to use injected adapters and synthetic artifacts.
- Recovery is conservative rather than automatic for a stage interrupted while an external process was running. An operator must inspect/reconcile that output and start a new run; this avoids unsafe duplicate exports.

## Final regression verification — 2026-12-01

- Full repository command: node --test --test-concurrency=1 Tests/*.test.mjs
- Result: 166 passed, 0 failed, 0 cancelled, 0 skipped; test duration 63.96 seconds; process runtime 65.13 seconds.
- The three schema-version expectation failures found in the initial parallel run were stale assertions expecting version 9; API, backup and Task Engine tests now correctly assert schema version 10.
- The sequential full-suite run passed every test. This is the current authoritative regression result.


## Binary GLB acceptance fixture — 2026-12-01

- The Khronos quality gate now has a real binary GLB 2.0 acceptance fixture with triangle geometry, JSON and BIN chunks, buffer views, and accessors.
- The fixture passes both the direct Khronos validator and the project-scoped `ModelAssetInspector.validateGltf` path from disk.
- Focused regression across GLB validation, discovery API, model inspection, Blender adapter, adapter lineage, and durable orchestration: 32 passed, 0 failed.
- This is artifact-level acceptance, not a claim that Blender or Godot actually ran. Those runtimes remain absent on BLADE.


## Raster and OpenEXR artifact integrity gates — 2026-12-01

- Added a streaming PNG chunk validator shared by Krita and Material Maker. It checks the PNG signature, IHDR-first ordering, legal dimensions/encoding fields, chunk boundaries, CRC-32 for every chunk, contiguous IDAT chunks, and a terminal IEND with no trailing bytes. Reads are bounded to 64 KiB blocks; no whole-image buffer is loaded.
- Krita PNG export now blocks truncated files, invalid chunk CRCs, malformed dimensions, and missing image-data/end chunks before atomic publication. Successful PNG exports include verified width/height and chunk-count metadata.
- Material Maker PNG outputs use the same integrity validator and expose validated dimensions/chunk count per texture file.
- Added an OpenEXR scanline validator for Material Maker. It parses the version and required header attributes, channel list, data window, compression, line order, offset table and every scanline chunk boundary. Tiled, deep, and multipart EXR variants are explicitly rejected by this scanline-only validator rather than being incorrectly marked valid.
- Added structurally valid PNG and OpenEXR fixtures plus rejection tests for truncated PNG, corrupt PNG CRC, and EXR files containing only a magic/version prefix.
- Focused Krita + Material Maker adapter tests: 20 passed, 0 failed. These tests use valid synthetic file structures and injected process runners; they do not claim the external applications ran.


## Combined artifact acceptance regression — 2026-12-01

- Re-ran the combined focused suite after final adapter, validator, and fixture changes: 30 passed, 0 failed, 0 cancelled, 0 skipped.
- The command covered Krita PNG export, Material Maker PNG and OpenEXR validation, adapter-to-lineage integration, durable pipeline orchestration/resume, and real binary GLB/Khronos acceptance.
- Syntax checks passed for both new validators, both modified adapters, and both binary test-fixture helpers.
- `git diff --check` passed. Existing LF-to-CRLF normalization warnings remain non-fatal.
- Full repository suite has not been rerun because BLADE has only about 0.07 GiB free RAM; the last completed full-suite result remains 166/166 from before these additions.
- No engine runtime was installed or executed. No files were staged, and no commit/push/merge was performed.


## OpenEXR scanline boundary hardening — 2026-12-01

- The scanline validator now collects every declared chunk byte range, sorts the ranges, and rejects overlap between chunk records. This closes a gap where individually in-bounds offsets could still alias or overlap another chunk.
- Material Maker regression coverage now rejects an out-of-bounds offset, duplicate chunk offset, overlapping chunk ranges, missing required compression attribute, tiled-file flag, and truncated chunk payload. All failures are checked before publication.
- Re-ran `node --check Platform/Engines/exr-integrity-validator.mjs` and the complete Material Maker adapter test file sequentially: 12 passed, 0 failed, 0 cancelled, 0 skipped. `git diff --check` passed with only expected Windows LF-to-CRLF warnings.
- Validation remains structural: it does not decompress or verify decoded EXR pixel samples. The fixture currently covers uncompressed scanline EXR; other compression layouts still need format-specific acceptance fixtures and spec review.
- Full repository suite remains intentionally deferred due to BLADE memory pressure. No external runtime was installed or executed; no files were staged or committed.


## PNG chunk-order and critical-chunk hardening — 2026-12-01

- PNG validation now rejects unknown critical chunks and chunk types with an invalid lowercase reserved bit, in addition to the existing CRC, chunk-boundary and required-chunk checks.
- IHDR dimensions are constrained to the PNG 31-bit maximum.
- Added negative fixtures for non-contiguous IDAT chunks, unknown critical chunks, malformed IEND and trailing bytes after IEND. Krita must reject each output before publication.
- Sequential Krita + Material Maker adapter regression: 22 passed, 0 failed, 0 cancelled, 0 skipped. Syntax checks for the PNG validator and fixture helper passed; `git diff --check` passed with expected Windows line-ending warnings.
- The PNG gate checks structural integrity and chunk CRCs; it does not decompress IDAT or validate decoded pixel rows. It is not presented as a complete PNG decoder.


## Godot export path hardening — 2026-12-01

- Changed Godot export directory preparation to walk each output-parent component from the canonical project root, reject symbolic links and non-directory components, create missing directories one level at a time, and verify each resolved component remains inside the project.
- This prevents the previous ordering flaw where recursive directory creation could traverse an existing junction before the containment check ran.
- Added a Windows junction regression test asserting that Godot export is blocked and no outside directory is created. The test and syntax checks have not yet been executed: BLADE free RAM fell to approximately 0.029 GiB, so further Node processes were skipped to avoid destabilizing the host.
- The check reduces symlink traversal risk but is not a kernel-level race-free directory handle implementation; concurrent filesystem mutation remains a residual TOCTOU risk.


## PNG structural edge-case hardening — 2026-12-01

- Extended the PNG validator to reject invalid lowercase reserved chunk-name bits, unknown critical chunks, and dimensions outside the PNG signed 31-bit range.
- Added reusable PNG fixture helpers for splitting IDAT around an ancillary chunk and inserting a chunk before IDAT.
- Added Krita negative tests for non-contiguous IDAT, unknown critical chunks, malformed IEND length, and trailing bytes after IEND.
- Syntax checks passed for the PNG validator, PNG fixture helper, and Krita adapter test file.
- The new PNG edge-case tests were not executed: BLADE free RAM fell to approximately 0.025 GiB, so test execution was skipped to avoid destabilizing the host. The prior 30-test combined focused result and 12-test Material Maker result predate these newest PNG changes.
- No external runtime was installed or executed; no files were staged or committed.


## OpenEXR scanline compression block-size correction

A specification review against the official OpenEXR file-layout documentation found that the scanline block-size table had incorrect entries for B44 and B44A. Both formats store 32 scanlines per block; the validator previously treated them as single-scanline blocks. The table is now corrected for the currently accepted compression codes 0–9:

| Compression code | Scanlines per block |
|---:|---:|
| 0 NO_COMPRESSION | 1 |
| 1 RLE | 1 |
| 2 ZIPS | 1 |
| 3 ZIP | 16 |
| 4 PIZ | 32 |
| 5 PXR24 | 16 |
| 6 B44 | 32 |
| 7 B44A | 32 |
| 8 DWAA | 32 |
| 9 DWAB | 256 |

The EXR fixture generator now emits the matching offset-table entry count and scanline y coordinates. A focused regression test covers all ten accepted codes, using a height one scanline larger than each block size to force a two-chunk layout. Fixture pixel payloads are synthetic and do not represent valid compressed image data; this test validates container layout and chunk boundaries only. Compression codes above 9 remain intentionally unsupported by this validator.

**Verification status:** code and test changes are written. Automated execution and syntax checks are deferred because the BLADE host reported only 25.65 MiB free physical memory. Do not interpret the new regression test as passed until it is run on a host with sufficient memory.

Specification: https://openexr.com/en/latest/OpenEXRFileLayout.html


## PNG palette and chunk-type hardening

The PNG structural validator now additionally checks raw chunk-type bytes are ASCII letters (not merely characters that decode to letters), enforces the uppercase reserved bit, and validates PLTE placement and structure. PLTE is rejected when duplicated, after IDAT, empty, oversized, malformed, or prohibited for grayscale/grayscale-alpha images. Indexed-color PNGs must contain PLTE before IDAT, and the palette entry count cannot exceed the indexed bit depth. Existing streaming CRC and bounded-read behavior is unchanged.

**Verification status:** these latest PNG changes have not been syntax-checked or executed. BLADE memory remains below a safe threshold; the tests must be run sequentially when resources recover. This remains structural validation only, not IDAT decompression or full pixel decoding.


## Latest format-specification coverage extension

A second review against the current OpenEXR file-layout specification extended scanline chunk-size handling to the two newer compression codes: HTJ2K256 (10, 256 scanlines per block) and HTJ2K32 (11, 32 scanlines per block). The validator and synthetic fixture generator now accept codes 0–11, with the regression test covering all twelve values. This is structural block-layout validation only; it does not validate HTJ2K compressed payloads.

The PNG specification review also found that zero-length IDAT chunks are explicitly valid. The validator no longer rejects them, and a Krita adapter regression test was added for an empty IDAT chunk between consecutive non-empty IDAT chunks. Empty IDAT chunks remain part of the contiguous IDAT sequence; an intervening ancillary chunk still causes rejection.

References: OpenEXR File Layout (Regular Scan Line Blocks): https://openexr.com/en/latest/OpenEXRFileLayout.html ; W3C PNG Third Edition, sections 5.3 and 11.2.3: https://www.w3.org/TR/png/


## Verification update — OpenEXR and raster adapter regressions

The OpenEXR scanline validator now covers compression codes 0–11, including HTJ2K256 and HTJ2K32. It also rejects RANDOM_Y line ordering for scanline files; RANDOM_Y is reserved for tiled image data. The PNG validator accepts zero-length IDAT chunks, enforces PLTE requirements and restrictions, checks raw ASCII chunk-type bytes, and enforces the PNG chunk-length limit.

**Executed verification:** Material Maker adapter tests: 13 passed, 0 failed. Krita adapter tests: 12 passed, 0 failed. Combined focused adapter result: 25 passed, 0 failed. Syntax checks for the changed JavaScript modules and tests passed; git diff --check passed. Tests use synthetic fixtures and injected runtime runners. Real Blender, Godot, Krita, and Material Maker binaries were not installed or executed. The full repository test suite was not run.



## OpenEXR DECREASING_Y and dimension-bound correction — 2026-12-01

- Verified against the official OpenEXR file-layout documentation: scanline offset-table entries are indexed in increasing Y order, while the physical scanline chunks may be written in decreasing Y order when lineOrder is DECREASING_Y.
- Updated the EXR fixture builder to generate multi-scanline ZIP chunks in reverse physical order while preserving increasing-Y offset-table indexing.
- Added a regression using ZIP compression, a 17-line data window and two chunks. It asserts that physical offsets descend in the offset table while the referenced chunk Y values remain [0, 16].
- Removed the incorrect limit that rejected any image height above 1,000,000 scanlines even when compression reduces the actual chunk count. The real resource bound remains on computed scanline chunk count (1,000,000 maximum), which also bounds the offset-table allocation.
- Material Maker adapter regression: 14 passed, 0 failed, 0 cancelled, 0 skipped. Syntax checks for the EXR fixture and Material Maker test passed.
- Validation is still structural: compressed payloads are not decompressed, and synthetic fixtures do not prove compatibility with real EXR encoders or pixel decoding. Tiled, deep and multipart remain unsupported by this validator.
- No external runtime was installed or executed. No files were staged or committed.
