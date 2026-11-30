# Asset Metadata Extraction and Registry

## Purpose
The Discovery workflow can register supported project files in the persistent Asset Catalog. The operation stores metadata records in SQLite; it never copies, uploads, executes, or modifies the original asset files.

## Components
- Extractor: `Platform/Engines/asset-metadata-extractor.mjs` — `AssetMetadataExtractor.extract(projectDirectory, discoveredFile)` revalidates the file and extracts safe filesystem metadata.
- Repository: `AssetRepository.upsertDiscovered(projectId, records)` — transactionally inserts or refreshes records using the existing unique key (project, relative path).
- API: `POST /api/v1/discovery/register` — rescans the registered project, validates workspace containment, extracts metadata, and syncs records.
- UI: Discovery screen provides the explicit “Register discovered assets” action.

## Metadata
Records include category/type, extension, MIME hint, byte size, modification timestamp, extraction timestamp, and source marker. MIME values are hints derived from file extension, not content-based format validation.

## Sync semantics
Existing records for discovered paths are updated in place; records not found in the current scan are preserved and never automatically deleted. The API reports inserted, updated, and unchanged counts. The scan limit remains 3,000 recognized files.

## Safety and limitations
- Project root and each discovered file are resolved/revalidated.
- Symbolic links and non-regular files are rejected by the extractor.
- Asset paths remain project-relative; no absolute filesystem paths are stored.
- This is metadata extraction only. It does not decode image dimensions, inspect model geometry, parse Unreal .uasset internals, generate thumbnails, or extract audio/video duration.
- No automatic deletion is performed because a partial scan must not erase valid catalog records.
