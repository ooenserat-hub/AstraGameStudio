# Blender and Krita Adapter Engineering Review

Date: 2026-11-30
Device: BLADE (Windows)
Branch: work/scene-transaction-engine-v4
The working tree already contained extensive uncommitted work before this review; this note is not a commit boundary.

## Scope

This review covers the local Blender and Krita adapters, their project-scoped API routes, Task Engine handlers, and tests. It does not claim that either upstream application is installed or that a real export has been executed on this machine.

## Verified command contracts

- Krita uses the official CLI pattern: `krita input.kra --export --export-filename output.png`. The official manual states that the output extension selects the export format and documents `--export-sequence` separately for animation frame sequences: https://docs.krita.org/en/reference_manual/linux_command_line.html
- Blender uses background mode, disables automatic execution of Python embedded in the input project, and passes a dedicated automation script. The official Blender manual documents `--disable-autoexec`, `--python`, and `--python-exit-code`: https://docs.blender.org/manual/en/5.1/advanced/command_line/arguments.html and https://docs.blender.org/manual/en/5.1/advanced/scripting/security.html

## Blender adapter contract

- Accepts only project-relative `.blend` input and `.glb` output paths.
- Resolves project and input paths and rejects paths outside the configured workspace/project.
- Rejects symbolic-link input files and symbolic-link/non-directory output path components.
- Creates output directories one component at a time, validating each component before proceeding.
- Uses a fixed temporary Python script and fixed CLI argument list; user input is passed as process arguments, not interpolated into Python source.
- Uses `--disable-autoexec` and `--python-exit-code 17`.
- Writes to a uniquely named staging file, validates the staged GLB through the existing `ModelAssetInspector.validateGltf`, and publishes using a same-directory hard link. The hard-link publication fails if another process already created the final path, preserving the competing file.
- Does not publish when Khronos validation fails.
- Enforces a 256 MiB output limit and removes temporary script/staging files on completion.

## Krita adapter contract

- Accepts only project-relative `.kra` input and PNG/JPEG/WebP/TIFF output.
- Resolves project and input paths and rejects paths outside the configured workspace/project.
- Rejects symbolic-link input files and symbolic-link/non-directory output path components.
- Creates output directories one component at a time, validating each component before proceeding.
- Uses Krita's documented CLI argument order and exports to a unique staging file with the requested extension.
- Checks regular-file status, size (maximum 128 MiB), and basic format signatures. PNG dimensions must be non-zero.
- Publishes via same-directory hard link; an existing destination is not replaced.
- Does not claim full image decoding, color-profile validation, layered-document verification, animation validation, or sprite-sheet slicing. Those require additional format-aware validation and workflow tests.

## API and task semantics

- Project-scoped routes: `POST /api/v1/projects/:projectId/blender/export-glb` and `POST /api/v1/projects/:projectId/krita/export-image`.
- Task types: `blender-export-glb` and `krita-export-image`.
- Adapter failures and blocked runtimes are recorded in Diagnostics.
- Task handlers now throw a typed failure when the adapter returns `passed: false`, so Task Engine marks the task and agent run as failed rather than incorrectly completing a task whose export did not pass.

## Tests added or strengthened

- Workspace containment and traversal rejection.
- Wrong extensions and missing runtime.
- Fixed CLI argument ordering and Blender Python exception exit-code configuration.
- Existing destination refusal.
- Output-directory junction rejection before creating anything outside the project.
- Atomic publication conflict: a competing file created during execution is preserved.
- Blender GLB quality-gate failure prevents final publication.
- Krita raster signature and non-zero PNG dimensions.
- Temporary staging files are removed after success/failure.
- Project-scoped API routes and Task Engine failure lifecycle.

## Residual risks and explicit limits

- Blender and Krita are not installed on BLADE; adapter tests inject a process runner. No real application process was executed.
- Blender's real GLB exporter/add-on availability and version compatibility still need an acceptance test against a pinned installed Blender build.
- The Khronos validation call is tested with an injected validator in adapter unit tests; the real integration route uses the existing validator, but the Blender executable has not produced a real artifact on this machine.
- Krita checks raster signatures and bounds, not complete image decoding. A malformed file can still pass a shallow signature check; a decoder-based validation stage is required for stronger integrity.
- Krita sprite-sheet extraction, layer-aware export, and animation frame export are not implemented.
- Executable discovery does not currently establish publisher signature or binary hash trust. Local executable installation remains an explicit trust boundary.
- No package installation, upstream source clone, or license/SBOM generation was performed in this review.

## Acceptance gate before declaring either integration production-ready

1. Pin the exact upstream release and binary provenance.
2. Install or otherwise provide the runtime under user approval.
3. Execute the real CLI against a controlled fixture project.
4. Verify output with independent format validation.
5. Verify output contents and dimensions/scene graph, not only file existence.
6. Verify failure, timeout, cancellation, and concurrent destination behavior.
7. Run the complete repository regression suite.
8. Record the runtime version, command, exit code, artifact SHA-256, validation report, and test report.
