# Astra Project System

This module is the first executable platform slice. It defines and validates the
repository-owned project manifest without depending on Unreal Engine binaries.

## Manifest

Each project uses `astra.project.json` with:
- schema version and stable UUID;
- project name and creation timestamp;
- Unreal Engine identifier and optional pinned version;
- requested output targets (currently Windows and Android).

## API

- `createProjectManifest(options)` creates and validates a manifest.
- `validateProjectManifest(value)` returns validation errors.
- `saveProjectManifest(directory, manifest)` creates the manifest exclusively.
  It refuses to overwrite an existing manifest.
- `loadProjectManifest(directory)` reads and validates an existing manifest.

## Verification

Run from the repository root:

```powershell
& 'C:\Program Files\nodejs\node.exe' --test Tests\project-system.test.mjs
```

The tests use Node.js built-ins only and temporary directories. They do not
require Unreal Engine or download dependencies.

## Workspace manager

`workspace.mjs` adds:
- `validateProjectDirectoryName(name)` for Windows-safe folder names.
- `resolveProjectDirectory(root, name)` to keep project folders inside the workspace root.
- `createProjectWorkspace(root, options)` to create a new folder and manifest without overwriting existing data.
- `listProjectWorkspaces(root)` to discover valid projects and report malformed manifests.

The workspace manager creates metadata only. It does not create Unreal assets,
download an engine, or claim that a game is buildable.
