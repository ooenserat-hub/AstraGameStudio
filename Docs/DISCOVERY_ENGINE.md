# Project Discovery Engine

## Purpose

The Discovery screen inventories supported files inside a registered AstraGameStudio project workspace. It is a local, read-only scan; it does not install software, import assets, modify source files, or upload project contents.

## Components

- Engine: `Platform/Engines/project-discovery-engine.mjs`
- API: `POST /api/v1/discovery/scan`
- UI: `Editor/Web/screens/discovery.mjs`
- Navigation: `Editor/Web/app.mjs` and `Editor/Web/index.html`
- Offline shell: `Editor/Web/sw.js`

## API contract

Request JSON:

```json
{ "projectId": "registered-project-id", "query": "optional text" }
```

- `projectId` is required and must resolve to an existing project.
- `query` is optional and limited to 120 characters.
- The project directory is resolved through the filesystem and must be a child of the configured workspace root.
- Missing projects return 404; paths outside the workspace return 403.

Response includes project identity, supported file inventory, counts by category, skipped-entry count, truncation status, text matches, and scan limits. Absolute filesystem paths are not returned.

## Discovery categories

The scanner recognizes source code, documentation, configuration, Unreal project/plugin descriptors, Godot scenes/resources, 3D model formats, images, audio, and video.

Text matching is limited to readable text-oriented extensions. It returns a short context snippet and never executes discovered code.

## Safety and resource limits

- Maximum 3,000 recognized files per scan.
- Maximum directory depth: 18.
- Text files larger than 512 KiB are not read for content matching.
- Symbolic links are skipped.
- Generated and dependency directories such as `.git`, `node_modules`, Unreal `Binaries`, `Intermediate`, `DerivedDataCache`, and `Saved` are skipped.
- Unknown file extensions are skipped.
- The scanner uses filesystem metadata and read-only file access.

## Known limitations

- This is an inventory and literal text search, not semantic search.
- It does not inspect binary contents, extract 3D model metadata, preview images, decode audio/video, or resolve third-party dependencies.
- Discovered files can be registered in the persistent Asset Catalog through `POST /api/v1/discovery/register`; see `Docs/ASSET_METADATA_REGISTRY.md`.
- It scans only registered project directories, not arbitrary folders on the PC.
- The scan is synchronous within one API request; large workspaces should later move to a cancellable background job.

## Verification

The API domain test creates a real source file inside a temporary project, scans it, checks its classification and literal text match, verifies the Discovery screen route, and verifies missing-project handling. The complete Node test suite remains the regression gate.
