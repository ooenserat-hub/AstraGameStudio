# Material Maker Adapter Engineering Review

Date: 2026-11-30
Device: BLADE (Windows)
Branch: work/scene-transaction-engine-v4

## Scope

This review covers the Material Maker command-line export adapter, project-scoped API route, Task Engine handler, Diagnostics reporting, and injected-runner tests. It does not claim that Material Maker is installed or that a real .ptex export has run on this machine.

## Verified upstream command contract

The official Material Maker command-line manual documents batch export using:

material_maker --export-material --target <engine> -o <output_path> <input_files>

The target engine/platform is selected by the --target argument, the output path is a directory, and one or more .ptex inputs are accepted. Official documentation:
- https://rodzill4.github.io/material-maker/doc/command_line.html
- https://rodzill4.github.io/material-maker/doc/export.html

The export documentation describes target-specific artifacts:
- Godot: a .tres material resource plus generated texture maps.
- Blender: PNG/EXR texture images only; the material must be assembled manually in Blender.
- Unity: a .mat material file plus generated texture maps.
- Unreal Engine 5: a Python script, texture files, and shader file; the script is executed inside Unreal's Python prompt.

## Adapter contract

- Accepts only project-relative .ptex input paths and project-relative output directory paths.
- Resolves the workspace/project/input and rejects traversal, symbolic-link/junction escapes, and non-regular input files.
- Supports an explicit allow-list of Godot, Blender, Unity, and Unreal export targets; arbitrary CLI target strings are rejected.
- Uses a fixed argument array and direct process execution; no shell interpolation is used.
- Exports into a unique staging directory adjacent to the requested destination.
- Inspects the generated tree with limits of 256 filesystem entries, depth 8, and 512 MiB total output.
- Rejects symbolic links, special filesystem entries, empty files, missing PNG/EXR texture maps, malformed PNG/EXR headers, and missing target-specific .tres, .mat, or .py artifacts where required.
- Publishes the validated staging directory by same-volume directory rename. A destination created concurrently is preserved and reported as a conflict.
- Cleans up the staging directory after success or failure.

## API and task integration

- Project-scoped API route: POST /api/v1/projects/:projectId/material-maker/export-material.
- Task type: material-maker-export.
- Required task input: inputPath, outputDirectory; optional target defaults to Godot.
- Adapter failures are written to Diagnostics. A blocked or failed adapter result throws a typed Task Engine error so the task cannot be marked completed incorrectly.

## Tests

- Missing runtime blocks before output directories are created.
- Fixed CLI argument order and target propagation.
- Successful staged export with a PNG texture and Godot .tres target artifact.
- Invalid PNG and missing target artifact rejection.
- Path traversal, unsupported target, and junction-based input escape rejection.
- Output junction rejection before writing outside the project.
- Concurrent destination conflict preserves the existing user file.
- Process timeout is reported and staging output is cleaned up.

## Explicit limits and residual risks

- Material Maker is not installed on BLADE. All adapter tests inject a process runner and synthetic output files; no real application execution is claimed.
- PNG/EXR checks inspect bounded file headers, not full image decoding or pixel correctness.
- .tres, .mat, and .py files are checked for presence and non-zero size, not parsed by their target engines.
- The adapter exports existing .ptex graphs; Astra does not yet create or edit Material Maker node graphs.
- Blender target export is texture generation only. It does not create a .blend material or connect nodes automatically.
- No upstream release pin, binary hash/signature verification, package installation, or SBOM generation was performed in this adapter milestone.

## Acceptance gate for production readiness

1. Pin an exact Material Maker release and record upstream provenance.
2. Install or provide the local runtime with user approval.
3. Export controlled .ptex fixtures for each supported target.
4. Validate every generated image with an independent decoder.
5. Import the generated target artifact into the actual Godot/Unity/Unreal application and verify material and texture assignments.
6. Verify timeout, cancellation, malformed graph, disk-full, and concurrent-output behavior.
7. Record runtime version, command, exit code, artifact manifest, SHA-256 hashes, and independent validation results.
