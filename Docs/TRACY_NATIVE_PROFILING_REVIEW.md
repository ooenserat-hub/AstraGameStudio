# Tracy Native Profiling Integration Review

Date: 2026-11-30
Branch: work/scene-transaction-engine-v4

## Scope

Astra now provides a local project inspector and an optional native C/C++ integration overlay for Tracy. It does not download Tracy, modify the user's CMakeLists.txt, instrument source files automatically, launch a viewer, or claim a live profiling session.

## Official integration contract

The official Tracy manual documents the following basic workflow:
- Add Tracy source to the project.
- Compile public/TracyClient.cpp into the application.
- Include tracy/Tracy.hpp in the native source files that need profiling.
- Define TRACY_ENABLE project-wide.
- Add FrameMark after each rendered frame and ZoneScoped at selected CPU scopes.
- Run the instrumented application and the independent Tracy viewer/server.

Official CMake guidance:
- Set TRACY_ENABLE and optional settings before add_subdirectory.
- add_subdirectory(<local Tracy source>) creates TracyClient / Tracy::TracyClient.
- Link the instrumented application target to Tracy::TracyClient.

Sources:
- https://github.com/wolfpld/tracy/blob/master/manual/tracy.tex
- https://github.com/wolfpld/tracy

## Astra implementation

- Registry metadata identifies Tracy as BSD-3-Clause and distinguishes profiler discovery from actual application instrumentation.
- Project inspector scans bounded C/C++ source/header files and CMakeLists.txt files, skips symlink directories and common generated/vendor trees, and caps the scan at 1,200 filesystem entries, depth 12, and 2 MiB per source file.
- Inspector reports local Tracy source checkout presence only when CMakeLists.txt and public/TracyClient.cpp are both present under a recognized project-local path.
- Inspector detects Tracy header inclusion, FrameMark/ASTRA_TRACY_FRAME_MARK, ZoneScoped/ASTRA_TRACY_ZONE, and TRACY_ENABLE markers.
- Generator creates AstraGenerated/Tracy/AstraTracy.hpp, tracy-integration.cmake, README.md, and integration-manifest.json using a unique staging directory.
- The generated wrapper compiles to no-op macros when TRACY_ENABLE is not defined.
- The generated CMake overlay links the target to Tracy::TracyClient and defaults to on-demand capture, localhost-only network access, no LAN broadcast, and no executable/source code transfer.
- Generation refuses an existing output directory and does not edit project CMakeLists.txt or C/C++ source files.
- API: GET /api/v1/projects/:projectId/tracy/inspect
- API: POST /api/v1/projects/:projectId/tracy/generate-integration
- Task Engine: tracy-inspect-project, tracy-generate-integration
- Diagnostics records inspection readiness and overlay generation.
- The Open Source Integrations screen exposes a project selector plus working Inspect project and Generate C++ overlay actions.

## Runtime boundary

The existing Astra editor/gameplay runtime is JavaScript. This Tracy adapter is intentionally scoped to native C/C++ projects. It does not claim to instrument JavaScript, browser rendering, WebAudio, or the current web game loop. Continue using the existing browser QA and JavaScript profiling tools for those paths.

## Verification

The test suite covers:
- Projects without native/CMake/Tracy prerequisites are reported as needing integration.
- A fixture with native sources, CMake, local Tracy layout, and instrumentation markers is detected.
- Symlinked source trees are not traversed.
- The overlay is generated with expected macros, CMake target linkage, and localhost/privacy defaults.
- Existing CMakeLists.txt and source files remain byte-for-byte unchanged.
- Existing generated output is never overwritten.
- Invalid target names and projects outside the workspace are rejected.
- API routes, Task Engine handlers, and Diagnostics records are exercised using an injected adapter.
- Browser UI test selects a project, invokes inspection, generates the overlay, and verifies the generated header and CMake fragment exist.

No live Tracy binary, C++ compiler build, network connection, trace capture, or viewer analysis has been run on BLADE because Tracy is not installed and no native application target is currently configured for it.

## Acceptance gate

1. Pin an exact Tracy release tag and commit SHA; retain BSD-3-Clause and third-party notices.
2. Place the reviewed Tracy source under a project-owned third_party/tracy directory.
3. Review generated CMake integration against the actual target and build system.
4. Add frame markers at the real frame boundary and zones only around selected hot paths.
5. Build a dedicated profiling configuration; keep profiling out of production builds unless intended.
6. Launch the actual instrumented application and separate Tracy viewer; verify connection and capture.
7. Compare instrumented and uninstrumented performance to quantify profiler overhead.
8. Validate local-only network settings and confirm no source/code transfer.
