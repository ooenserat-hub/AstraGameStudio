# Platform Engineering: Database, Engines, API, and Screens

## Implemented boundary

The current vertical slice is a local Windows application service:
Browser UI -> HTTP API -> Engine / Project services -> repositories -> SQLite.

The API binds to 127.0.0.1 only. It is not exposed to the LAN. Unreal discovery is read-only; it does not install or launch Unreal.

## Database

Database engine: SQLite through Node.js `node:sqlite` (Node 26.13.0 on the tested workstation).
Default database: `%LOCALAPPDATA%\AstraGameStudio\astra.sqlite`.
Migrations are versioned and recorded in `schema_migrations`.

| Table | Purpose | Key relationships |
|---|---|---|
| schema_migrations | Applied schema versions | Primary key: version |
| projects | Registered game projects | Root record |
| engine_installations | Detected Unreal installations | Engine metadata |
| assets | Project asset catalog | project_id -> projects |
| plugins | Project/global plugin state | project_id -> projects |
| tasks | Work items for automation | project_id -> projects |
| agent_runs | Agent execution records | task_id -> tasks |
| diagnostics | Engine and platform findings | project_id -> projects |
| api_audit | HTTP request audit trail | No foreign key |
| settings | Local platform settings | Primary key: key |

Indexes cover project asset lookup, task status, diagnostics chronology, and task-to-agent runs.
Foreign keys are enabled. Project deletion cascades to project-owned assets/plugins/tasks/diagnostics; agent task references are set NULL when tasks are deleted.

## Database classes

- `DatabaseConnection`: opens SQLite, enables foreign keys/WAL/busy timeout, applies migrations, closes the connection.
- `ProjectRepository`: list, getById, create, updateStatus.
- `DiagnosticsRepository`: add and list structured diagnostics.

The other tables are schema foundations at this stage; dedicated repositories for assets, plugins, tasks, agents, settings, and engine installations are not implemented yet.

## Project system classes

- `createProjectManifest`: creates a versioned project manifest.
- `validateProjectManifest`: validates identity, engine metadata, dates, and targets.
- `saveProjectManifest`: exclusive create; never overwrites an existing manifest.
- `loadProjectManifest`: reads and validates a manifest.
- `validateProjectDirectoryName`: validates Windows-safe directory names.
- `resolveProjectDirectory`: constrains a project directory to the workspace root.
- `createProjectWorkspace`: creates the workspace and manifest.
- `listProjectWorkspaces`: discovers valid projects and reports malformed manifests.

## Engine classes

- `UnrealEngineDiscovery`: searches configured Epic Games roots and checks for UnrealEditor.exe.
- `validateInstallation`: checks whether the editor executable exists.
- `launchProject`: validates the installation and project `.uproject` file, then starts Unreal Editor explicitly.

This provides installation discovery and explicit project launch. It does not yet validate Visual Studio C++ workloads, SDK/NDK/JDK, engine version compatibility, cooking, or packaging.

## HTTP API v1

Base URL: `http://127.0.0.1:8790/api/v1`.

| Method | Route | Function |
|---|---|---|
| GET | /health | API and database readiness |
| GET | /projects | Registered projects |
| POST | /projects | Create workspace and register project |
| GET | /engines/unreal | Discover Unreal installations |
| POST | /diagnostics/run | Run and persist Unreal discovery diagnostics |
| GET | /diagnostics | Read diagnostics; optional projectId query |
| POST | /engines/unreal/launch | Explicitly open a project `.uproject` in a validated Unreal Editor installation |

Request bodies are JSON. Project creation currently accepts `name`, optional `engineVersion`, and optional `targets`.
Responses are JSON. Errors return an error code and message. Request bodies are limited to 64 KiB.

## Screens and screen-to-engine connections

The browser UI is served by the same local API process.

| Screen | File | API connections | Engine/service |
|---|---|---|---|
| Overview | Editor/Web/screens/dashboard.mjs | health, projects, engines, diagnostics | API + Database |
| Projects | Editor/Web/screens/projects.mjs | GET/POST projects | Project System + ProjectRepository |
| Engine Diagnostics | Editor/Web/screens/engines.mjs | engines/unreal, diagnostics/run | UnrealEngineDiscovery + DiagnosticsRepository |

Shared UI entry points:
- `Editor/Web/index.html`: shell and navigation.
- `Editor/Web/app.mjs`: navigation, API client, error handling.
- `Editor/Web/style.css`: responsive light UI.

## Run locally

From the repository root:

```powershell
& 'C:\Program Files\nodejs\node.exe' Platform\Api\server.mjs
```

Open `http://127.0.0.1:8790/`.

Run tests:

```powershell
& 'C:\Program Files\nodejs\node.exe' --test
```

## Verification status

- SQLite migration and repository tests: passing.
- API integration test: passing, including UI serving and project creation.
- Project and workspace tests: passing.
- Total current automated tests: 13 passing.
- JavaScript syntax checks: passing.
- Git whitespace check: passing.

## Not yet implemented

1. Dedicated repositories/classes for assets, plugins, tasks, agent runs, engine installations, and settings.
2. Authentication/authorization for remote access; current service intentionally remains loopback-only.
3. API pagination, schema validation library, rate limiting, and request correlation IDs.
4. Real engine toolchain validation and safe process invocation.
5. Scene editor, viewport, hierarchy, inspector, asset browser, and Unreal editor bridge.
6. AI orchestration and permissioned tool execution.
7. Build/package pipelines for Windows and Android.
8. UI end-to-end browser automation and accessibility review.

Do not mark those capabilities complete until implementation and test evidence exist.

## Additional repository classes and API routes

Domain repositories are implemented in `Platform/Database/repositories/domain-repositories.mjs`:
- `AssetRepository`: list and create asset metadata records.
- `PluginRepository`: list and upsert enabled/version/config state.
- `TaskRepository`: list, create, and update task status/results.
- `AgentRunRepository`: create and list agent-run records.
- `EngineInstallationRepository`: list and upsert discovered engine installations.
- `SettingsRepository`: read and upsert JSON settings.

Additional API routes:
- GET/POST `/api/v1/assets` (GET requires projectId).
- GET/POST `/api/v1/plugins`.
- GET/POST `/api/v1/tasks`.
- GET/PUT `/api/v1/settings` (GET requires key).
- GET `/api/v1/engine-installations`.

The Task API creates queue records only. It does not launch an autonomous agent. Agent-run records are not yet exposed as a public API.

## Expanded screens

The UI now has seven separately implemented screen modules:
- Overview: `screens/dashboard.mjs`
- Projects: `screens/projects.mjs`
- Engine Diagnostics: `screens/engines.mjs`
- Assets: `screens/assets.mjs`
- Tasks: `screens/tasks.mjs`
- Plugins: `screens/plugins.mjs`
- Settings: `screens/settings.mjs`

Each screen uses the shared API client in `app.mjs`; no screen accesses SQLite directly.

## Latest verification

- 15 automated tests passing across project system, workspace manager, database/repositories, API routes, and screen serving.
- All seven screen modules and shared UI assets return HTTP 200 from the running local service.
- API health returns HTTP 200 and reports SQLite connected.
- Server process is running on BLADE at `http://127.0.0.1:8790/`.


## Reliability hardening: API audit and database backups

### API audit fallback

The API writes request audit rows to `api_audit`. If that insert fails, it appends a minimized JSONL event to `<databasePath>.audit-fallback.jsonl`. The fallback excludes request bodies and secrets. The `/api/v1/health` response reports in-process fallback write counters and the timestamp of the last audit failure. If the fallback file also fails, the service emits a safe error code to the process log and increments a failure counter; the original HTTP response is not replaced.

### SQLite backup manager

`Platform/Database/backup-manager.mjs` provides:
- Consistent online backups through Node `node:sqlite` backup API.
- A JSON manifest with format/version, timestamp, filename, byte size, SHA-256 and schema version.
- Backup validation before restore: manifest identity, file size, checksum, SQLite `integrity_check`, foreign-key check, and migration version.
- Restore staging into a separate file, validation before replacement, and a pre-restore safety copy with its own SHA-256 manifest.
- Replacement by rename with rollback to the previous database if the new database cannot be opened/migrated/validated. A recovered connection is attached to the thrown error if recovery was required.

The local API exposes `POST /api/v1/database/backup`. Restore is intentionally not exposed as an HTTP route: the current API owns repositories bound to one SQLite connection, so a safe live restore requires a coordinated service lifecycle/rebind operation. Use `DatabaseBackupManager.restoreBackup` only from an offline/maintenance workflow and replace all repository references with the returned connection before resuming requests.

### Verification evidence

- Backup manager tests cover successful online backup, checksum mismatch, manifest tampering, rejection before live database mutation, and successful restore with pre-restore safety copy.
- API integration test covers backup creation through the local endpoint.
- Re-run the complete test suite and syntax checks after subsequent changes; do not infer production readiness from these focused tests alone.
