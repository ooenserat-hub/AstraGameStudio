# AstraGameStudio Integration: Khronos glTF Validator

## Provenance

- Repository: https://github.com/KhronosGroup/glTF-Validator
- Source commit inspected: 40a561dad1bfaee4f1adbcb3d0fb0718fdf6b200 (2026-11-24)
- License: Apache-2.0
- Runtime package: gltf-validator 2.0.0-dev.3.10
- Runtime package integrity: recorded in astra-integration.json
- Runtime implementation: official Dart-to-JavaScript build from the upstream npm distribution
- Preserved notices: package/LICENSE and package/NOTICES

The upstream Git repository omits the generated Dart-to-JavaScript runtime from its checkout due to ignore rules. The official npm tarball was therefore inspected and pinned rather than attempting to run an incomplete checkout. Its exact integrity and SHA-256 hashes are recorded in the manifest.

## Capability

The validator checks glTF 2.0 JSON and GLB structure, schema properties, internal references, binary buffers/accessors, animation data, images, and supported extensions. It returns structured issue codes, severities, JSON pointers, and asset metadata.

This is complementary to Astra's ModelAssetInspector:
- ModelAssetInspector parses supported model formats, computes geometry previews, and applies supported scene transforms.
- Khronos Validator checks normative glTF 2.0 conformance and reports specification-level errors/warnings.
- Neither engine silently rewrites or repairs source assets.

## Astra-native source and connection

- Vendored official runtime: Integrations/KhronosGLTFValidator/package/
- Astra wrapper: Platform/Engines/gltf-validation-engine.mjs
- Project-safe asset integration: Platform/Engines/model-asset-inspector.mjs
- API: POST /api/v1/discovery/validate-model
- Orchestration task: validate-gltf-asset.
- Automatic import gate: discovery/register validates every discovered GLTF/GLB before catalog registration; failed assets are returned in rejectedAssets and are not registered.
- Input: { projectId, relativePath }
- Output: project identity plus validator version, pass/fail, issue counts, issue messages, JSON pointers, asset metadata, and resource accounting.

The project API verifies that the project is inside the configured workspace before the validator runs.

## Task engine and registration quality gate

The TaskExecutionEngine exposes validate-gltf-asset. Discovery registration also validates every discovered glTF/GLB before adding it to the asset catalog. Invalid assets are excluded and reported; they are not silently accepted.

## Security and resource controls

- Asset size capped at 64 MiB by the existing model inspector.
- External glTF resources are preflighted before validator invocation.
- External URIs must be relative to the project and cannot contain schemes, absolute paths, traversal outside the project, query/fragment components, or backslashes.
- Symlinks and files resolving outside the project are rejected.
- Maximum 64 external resources, 64 MiB each, and 128 MiB aggregate.
- Reports are capped at 100 issues.
- No network access, paid API, cloud service, or credentials are required.
- Validation is read-only.

## Validation evidence

- Minimal valid glTF 2.0 accepted with zero errors.
- Invalid glTF major version rejected with UNKNOWN_ASSET_MAJOR_VERSION and pointer /asset/version.
- Project API test validates valid and invalid files and rejects path traversal and unsupported formats.
- External-resource tests prove in-project resources are loaded and out-of-project paths are blocked.
- Full repository suite is required after integration.

## Status

- Source inspected: yes.
- License and notices preserved: yes.
- Runtime vendored and hash-pinned: yes.
- Astra adapter implemented: yes.
- API connected: yes.
- Unit and API integration tests: passed.
- Production workflow validation: pending connection to the asset import/registration quality gate.
