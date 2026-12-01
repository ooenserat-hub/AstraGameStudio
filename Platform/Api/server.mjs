import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { DatabaseConnection } from '../Database/connection.mjs';
import { DatabaseBackupManager } from '../Database/backup-manager.mjs';
import { ProjectRepository } from '../Database/repositories/project-repository.mjs';
import { DiagnosticsRepository } from '../Database/repositories/diagnostics-repository.mjs';
import { AssetRepository, AssetPipelineJournalRepository, PluginRepository, TaskRepository, AgentRunRepository, EngineInstallationRepository, SettingsRepository } from '../Database/repositories/domain-repositories.mjs';
import { SceneRepository } from '../Database/repositories/scene-repository.mjs';
import { validateHierarchy } from '../../Games/SceneRuntime/scene-hierarchy.mjs';
import { createProjectWorkspace, removeCreatedProjectWorkspace } from '../ProjectSystem/workspace.mjs';
import { UnrealEngineDiscovery } from '../Engines/unreal-discovery.mjs';
import { TaskExecutionEngine } from '../Engines/task-execution-engine.mjs';
import { LocalSearchEngine } from '../Engines/local-search-engine.mjs';
import { ProjectDiscoveryEngine } from '../Engines/project-discovery-engine.mjs';
import { AssetMetadataExtractor } from '../Engines/asset-metadata-extractor.mjs';
import { ModelAssetInspector } from '../Engines/model-asset-inspector.mjs';
import { BrowserGameTestEngine } from '../Engines/browser-game-test-engine.mjs';
import { gameTestProfileRegistry } from '../Engines/game-test-profile-registry.mjs';
import { OpenSourceCapabilityCatalog } from '../Engines/open-source-capability-catalog.mjs';
import { OpenSourceIntegrationRegistry } from '../Engines/open-source-integration-registry.mjs';
import { GodotEngineAdapter } from '../Engines/godot-engine-adapter.mjs';
import { BlenderEngineAdapter } from '../Engines/blender-engine-adapter.mjs';
import { KritaEngineAdapter } from '../Engines/krita-engine-adapter.mjs';
import { MaterialMakerEngineAdapter } from '../Engines/material-maker-engine-adapter.mjs';
import { UniversalAssetOrchestrator } from '../Engines/universal-asset-orchestrator.mjs';
import { TracyProfilerAdapter } from '../Engines/tracy-profiler-adapter.mjs';
import { gameProductionReadinessGate } from '../Engines/game-production-readiness-gate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(HERE, '../../Editor/Web');
const DEFAULT_DATA = path.join(process.env.LOCALAPPDATA || os.homedir(), 'AstraGameStudio');
const DEFAULT_WORKSPACE = path.join(os.homedir(), 'Documents', 'AstraGameStudio', 'Projects');
const STATIC_FILES = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/dashboard.mjs', ['screens/dashboard.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/projects.mjs', ['screens/projects.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/engines.mjs', ['screens/engines.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/integrations.mjs', ['screens/integrations.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/assets.mjs', ['screens/assets.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/tasks.mjs', ['screens/tasks.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/plugins.mjs', ['screens/plugins.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/settings.mjs', ['screens/settings.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/games.mjs', ['screens/games.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/search.mjs', ['screens/search.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/discovery.mjs', ['screens/discovery.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/scene-studio.mjs', ['screens/scene-studio.mjs', 'text/javascript; charset=utf-8']],
  ['/game/', ['../../Games/FirstPlayable/index.html', 'text/html; charset=utf-8']],
  ['/coin-catcher/', ['../../Games/CoinCatcher/index.html', 'text/html; charset=utf-8']],
  ['/coin-catcher.css', ['../../Games/CoinCatcher/coin-catcher.css', 'text/css; charset=utf-8']],
  ['/coin-catcher.js', ['../../Games/CoinCatcher/coin-catcher.js', 'text/javascript; charset=utf-8']],
  ['/afterfall/', ['../../Games/Afterfall/index.html', 'text/html; charset=utf-8']],
  ['/afterfall.css', ['../../Games/Afterfall/afterfall.css', 'text/css; charset=utf-8']],
  ['/afterfall.js', ['../../Games/Afterfall/afterfall.js', 'text/javascript; charset=utf-8']],
  ['/afterfall/save-system.js', ['../../Games/Afterfall/save-system.js', 'text/javascript; charset=utf-8']],
  ['/afterfall-3d/', ['../../Games/Afterfall3D/launch.html', 'text/html; charset=utf-8']],
  ['/afterfall/afterfall.css', ['../../Games/Afterfall/afterfall.css', 'text/css; charset=utf-8']],
  ['/afterfall/afterfall.js', ['../../Games/Afterfall/afterfall.js', 'text/javascript; charset=utf-8']],
  ['/scene/', ['../../Games/SceneRuntime/index.html', 'text/html; charset=utf-8']],
  ['/scene-runtime.js', ['../../Games/SceneRuntime/scene-runtime.js', 'text/javascript; charset=utf-8']],
  ['/scene-camera.mjs', ['../../Games/SceneRuntime/scene-camera.mjs', 'text/javascript; charset=utf-8']],
  ['/scene-groups.mjs', ['../../Games/SceneRuntime/scene-groups.mjs', 'text/javascript; charset=utf-8']],
  ['/scene-hierarchy.mjs', ['../../Games/SceneRuntime/scene-hierarchy.mjs', 'text/javascript; charset=utf-8']],
  ['/scene-transactions.mjs', ['../../Games/SceneRuntime/scene-transactions.mjs', 'text/javascript; charset=utf-8']],
  ['/collision-geometry.mjs', ['../../Games/SceneRuntime/collision-geometry.mjs', 'text/javascript; charset=utf-8']],
  ['/game.css', ['../../Games/FirstPlayable/game.css', 'text/css; charset=utf-8']],
  ['/game.js', ['../../Games/FirstPlayable/game.js', 'text/javascript; charset=utf-8']],
]);

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}
async function readJson(request) {
  const chunks = []; let size = 0;
  for await (const chunk of request) { size += Buffer.byteLength(chunk); if (size > 64 * 1024) throw Object.assign(new Error('Request body too large'), { status: 413 }); chunks.push(chunk); }
  if (!size) return {};
  let value; try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400 }); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Object.assign(new Error('JSON body must be an object'), { status: 400 });
  return value;
}
function isLoopbackHost(value) {
  try {
    const hostname = new URL('http://' + value).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
  } catch { return false; }
}
function requireLocalBrowserRequest(request) {
  if (!isLoopbackHost(request.headers.host || '')) {
    throw Object.assign(new Error('Requests must target the local AstraGameStudio host'), { status: 403 });
  }
  const origin = request.headers.origin;
  if (origin !== undefined) {
    let originHost = '';
    try { originHost = new URL(origin).host; } catch { /* rejected below */ }
    if (!originHost || !isLoopbackHost(originHost)) {
      throw Object.assign(new Error('Cross-origin browser requests are not allowed'), { status: 403 });
    }
  }
}
function requireString(value, field, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw Object.assign(new Error('Invalid ' + field), { status: 400 });
  return value.trim();
}
function validateSceneDocument(scene) {
  if (!scene || typeof scene !== 'object' || Array.isArray(scene) || ![1,2,3].includes(scene.version) || !Array.isArray(scene.objects) || scene.objects.length > 500) {
    throw Object.assign(new Error('scene must be a version 1, 2 or 3 document with at most 500 objects'), { status: 400 });
  }
  const groups = scene.version >= 2 ? scene.groups : [];
  if (scene.version >= 2 && (!Array.isArray(groups) || groups.length > 100)) throw Object.assign(new Error('scene v2 requires at most 100 groups'), { status: 400 });
  const groupIds = new Set();
  for (const group of groups || []) {
    if (!group || typeof group.id !== 'string' || !group.id || group.id.length > 80 || groupIds.has(group.id) ||
        typeof group.name !== 'string' || !group.name.trim() || group.name.length > 60 ||
        typeof group.visible !== 'boolean' || typeof group.locked !== 'boolean') {
      throw Object.assign(new Error('Invalid scene group'), { status: 400 });
    }
    groupIds.add(group.id);
  }
  const objectIds = new Set();
  for (const object of scene.objects) {
    if (!object || typeof object !== 'object' || !['rect','circle','triangle'].includes(object.type) ||
        typeof object.id !== 'string' || !object.id || object.id.length > 64 || objectIds.has(object.id) ||
        ![object.x,object.y,object.width,object.height].every(value => Number.isFinite(value) && Math.abs(value) <= 10000) ||
        object.width <= 0 || object.height <= 0 ||
        typeof object.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(object.color) ||
        (scene.version >= 2 && object.groupId != null && !groupIds.has(object.groupId))) {
      throw Object.assign(new Error('Invalid scene object or group reference'), { status: 400 });
    }
    objectIds.add(object.id);
  }
  if (scene.version === 3) { try { validateHierarchy(scene); } catch (error) { throw Object.assign(error, { status: 400 }); } }
  return scene;
}
function validateAssetPath(value) {
  const relativePath = requireString(value, 'relativePath', 1024);
  if (relativePath.includes('\\') || relativePath.includes('\0') || path.posix.isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath)) throw Object.assign(new Error('Asset path must be a safe project-relative path'), { status: 400 });
  if (relativePath.split('/').some(segment => !segment || segment === '.' || segment === '..')) throw Object.assign(new Error('Asset path contains an invalid path segment'), { status: 400 });
  return relativePath;
}

function inferAssetCategory(relativePath, fallback = 'generated-asset') {
  const extension = path.extname(relativePath).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff', '.exr'].includes(extension)) return 'texture';
  if (['.glb', '.gltf', '.obj', '.fbx', '.stl', '.blend'].includes(extension)) return 'model';
  if (['.ptex', '.tres', '.mat'].includes(extension)) return 'material';
  if (extension === '.kra') return 'artwork-source';
  if (extension === '.py') return 'material-resource';
  return fallback;
}

export async function createAstraApi({ databasePath = path.join(DEFAULT_DATA, 'astra.sqlite'),
  workspaceRoot = DEFAULT_WORKSPACE, host = '127.0.0.1', port = 8790, godotEngineAdapter = null, blenderEngineAdapter = null, kritaEngineAdapter = null, materialMakerEngineAdapter = null, tracyProfilerAdapter = null, universalAssetOrchestrator = null } = {}) {
  await mkdir(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseConnection(databasePath);
  await database.migrate();
  const db = database.db;
  const databaseBackups = new DatabaseBackupManager({ databasePath, backupDirectory: path.join(path.dirname(databasePath), 'backups') });
  const projects = new ProjectRepository(db);
  const diagnostics = new DiagnosticsRepository(db);
  const assets = new AssetRepository(db);
  const assetPipelineJournal = new AssetPipelineJournalRepository(db);
  const interruptedPipelineRuns = assetPipelineJournal.markAbandonedRunsInterrupted();
  if (interruptedPipelineRuns > 0) diagnostics.add({ component: 'universal-asset-orchestrator', severity: 'warning',
    code: 'PIPELINE_RUNS_RECOVERED_AS_INTERRUPTED', message: 'Interrupted pipeline runs require output reconciliation before retry',
    details: { count: interruptedPipelineRuns } });
  const plugins = new PluginRepository(db);
  const tasks = new TaskRepository(db);
  const agents = new AgentRunRepository(db);
  const engineRecords = new EngineInstallationRepository(db);
  const settings = new SettingsRepository(db);
  const scenes = new SceneRepository(db);
  const engines = new UnrealEngineDiscovery();
  const taskEngine = new TaskExecutionEngine({ tasks, agentRuns: agents });
  const searchEngine = new LocalSearchEngine(db);
  const discoveryEngine = new ProjectDiscoveryEngine();
  const assetMetadataExtractor = new AssetMetadataExtractor();
  const modelAssetInspector = new ModelAssetInspector();
  const capabilityCatalog = new OpenSourceCapabilityCatalog();
  const openSourceIntegrations = new OpenSourceIntegrationRegistry();
  const godotAdapter = godotEngineAdapter || new GodotEngineAdapter({ workspaceRoot });
  const blenderAdapter = blenderEngineAdapter || new BlenderEngineAdapter({ workspaceRoot, inspector: modelAssetInspector });
  const kritaAdapter = kritaEngineAdapter || new KritaEngineAdapter({ workspaceRoot });
  const materialMakerAdapter = materialMakerEngineAdapter || new MaterialMakerEngineAdapter({ workspaceRoot });
  const tracyAdapter = tracyProfilerAdapter || new TracyProfilerAdapter({ workspaceRoot });
  const browserGameTestEngine = new BrowserGameTestEngine();

  async function extractToolAsset(project, relativePath, fallbackCategory = 'generated-asset') {
    const safePath = validateAssetPath(relativePath);
    return assetMetadataExtractor.extract(project.directory, {
      path: safePath,
      extension: path.extname(safePath).toLowerCase(),
      category: inferAssetCategory(safePath, fallbackCategory),
    });
  }

  async function captureToolSource(project, sourcePath) {
    try {
      return await extractToolAsset(project, sourcePath, 'source-asset');
    } catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function persistToolLineage({ project, sourcePath, sourceSnapshot, derivedPaths, toolId, toolVersion, transformation, metadata = {} }) {
    const source = validateAssetPath(sourcePath);
    if (!sourceSnapshot || sourceSnapshot.relativePath !== source || sourceSnapshot.metadata?.integrity?.verifiedDuringRead !== true) {
      throw Object.assign(new Error('A verified pre-execution source snapshot is required'), { status: 409, code: 'ASSET_SOURCE_SNAPSHOT_REQUIRED' });
    }
    const outputs = [...new Set(derivedPaths.map(validateAssetPath))];
    if (!outputs.length || outputs.includes(source)) throw Object.assign(new Error('Transformation outputs must be distinct from their source'), { status: 400, code: 'ASSET_LINEAGE_PATH_INVALID' });
    const currentSource = await extractToolAsset(project, source, 'source-asset');
    if (currentSource.metadata.integrity.digest !== sourceSnapshot.metadata.integrity.digest || currentSource.metadata.sizeBytes !== sourceSnapshot.metadata.sizeBytes) {
      throw Object.assign(new Error('Source asset changed while the tool was executing; lineage was not recorded'), { status: 409, code: 'ASSET_SOURCE_CHANGED_DURING_TRANSFORM' });
    }
    const outputRecords = await Promise.all(outputs.map(relativePath => extractToolAsset(project, relativePath)));
    const records = [sourceSnapshot, ...outputRecords];
    const lineageEdges = outputs.map(derivedPath => ({
      sourcePath: source, derivedPath, transformation, toolId, toolVersion: toolVersion || null,
      metadata: { ...metadata, qualityGate: 'PASSED', sourcePath: source, derivedPath },
    }));
    return assets.recordTransformationAtomic({ projectId: project.id, records, lineageEdges });
  }

  const assetOrchestrator = universalAssetOrchestrator || new UniversalAssetOrchestrator({
    blenderAdapter, kritaAdapter, materialMakerAdapter, godotAdapter,
    captureSource: captureToolSource,
    persistTransformation: persistToolLineage,
    journal: assetPipelineJournal,
    captureOutputs: async (project, paths) => Promise.all(paths.map(async relativePath => {
      const record = await extractToolAsset(project, relativePath);
      return { relativePath, sha256: record.metadata.integrity.digest, sizeBytes: record.metadata.sizeBytes };
    })),
  });

  taskEngine.register('universal-asset-pipeline', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Universal asset pipeline requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const pipeline = await assetOrchestrator.run({ project, stages: task.input?.stages, runId: task.id });
    if (pipeline.status !== 'completed') {
      throw Object.assign(new Error('Universal asset pipeline did not complete all stages'), {
        status: 422, code: 'ASSET_PIPELINE_' + pipeline.status.toUpperCase(), details: pipeline,
      });
    }
    return pipeline;
  });

  const auditFallbackPath = databasePath + '.audit-fallback.jsonl';
  const auditHealth = { fallbackWrites: 0, fallbackWriteFailures: 0, lastFailureAt: null };

  async function recordAuditFailure(error, request, url, status, started) {
    const record = {
      timestamp: new Date().toISOString(), method: request.method, route: url.pathname,
      statusCode: status, durationMs: Date.now() - started,
      errorCode: 'AUDIT_WRITE_FAILED',
    };
    auditHealth.lastFailureAt = record.timestamp;
    try {
      await appendFile(auditFallbackPath, JSON.stringify(record) + '\n', { encoding: 'utf8', mode: 0o600 });
      auditHealth.fallbackWrites += 1;
    } catch (fallbackError) {
      auditHealth.fallbackWriteFailures += 1;
      console.error('AstraGameStudio audit fallback write failed:', fallbackError?.code || 'FILE_WRITE_FAILED');
    }
  }
  taskEngine.register('production-capability-context', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Production capability tasks require projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const capabilityId = requireString(input.capabilityId, 'capabilityId', 64);
    const brief = input.brief == null ? '' : requireString(input.brief, 'brief', 12000);
    const capability = await capabilityCatalog.getCapability(capabilityId);
    if (!capability) throw Object.assign(new Error('Production capability not found'), { status: 404 });
    return {
      capability: { id: capability.id, name: capability.name, role: capability.role, source: capability.source, license: capability.license },
      project: { id: project.id, name: project.name },
      brief,
      instructions: capability.instructions,
      supportingFiles: capability.supportingFiles,
      supportingFilesTruncated: capability.supportingFilesTruncated,
      handoff: {
        state: 'READY_FOR_AGENT',
        nextAction: 'An authorized production agent must execute the skill instructions and validate all outputs.',
        externalProvidersEnabled: false,
      },
    };
  });
  taskEngine.register('blender-export-glb', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Blender export task requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const inputPath = requireString(input.inputPath, 'inputPath', 512);
    const outputPath = requireString(input.outputPath, 'outputPath', 512);
    const sourceSnapshot = await captureToolSource(project, inputPath);
    const result = await blenderAdapter.exportGlb({ projectDirectory: project.directory, inputPath, outputPath });
    diagnostics.add({ component: 'blender-adapter', severity: result.passed ? 'info' : 'warning',
      code: result.passed ? 'BLENDER_GLB_EXPORT_VALIDATED' : (result.error || 'BLENDER_GLB_EXPORT_BLOCKED'),
      projectId: project.id, message: result.passed ? 'Blender GLB export passed Khronos validation' : 'Blender GLB export did not pass its quality gate',
      details: { inputPath, outputPath, passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
    if (!result.passed) throw Object.assign(new Error(result.message || 'Blender export did not pass its quality gate'), { code: result.error || 'BLENDER_EXPORT_FAILED' });
    const assetRegistration = await persistToolLineage({ project, sourcePath: inputPath, sourceSnapshot, derivedPaths: [outputPath], toolId: 'blender', toolVersion: result.version, transformation: 'blender-export-glb', metadata: { outputSizeBytes: result.outputSizeBytes, validation: result.validation || null } });
    return { project: { id: project.id, name: project.name }, ...result, assetRegistration,
      nextAction: result.passed ? 'GLB asset passed Khronos validation and may proceed to the Godot import stage.' : 'Block downstream Godot import until Blender export and GLB validation pass.' };
  });
  taskEngine.register('krita-export-image', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Krita export task requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const inputPath = requireString(input.inputPath, 'inputPath', 512);
    const outputPath = requireString(input.outputPath, 'outputPath', 512);
    const sourceSnapshot = await captureToolSource(project, inputPath);
    const result = await kritaAdapter.exportImage({ projectDirectory: project.directory, inputPath, outputPath });
    diagnostics.add({ component: 'krita-adapter', severity: result.passed ? 'info' : 'warning',
      code: result.passed ? 'KRITA_IMAGE_EXPORT_VALIDATED' : (result.error || 'KRITA_IMAGE_EXPORT_BLOCKED'),
      projectId: project.id, message: result.passed ? 'Krita image export passed raster signature validation' : 'Krita image export did not pass its quality gate',
      details: { inputPath, outputPath, passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
    if (!result.passed) throw Object.assign(new Error(result.message || 'Krita export did not pass its quality gate'), { code: result.error || 'KRITA_EXPORT_FAILED' });
    const assetRegistration = await persistToolLineage({ project, sourcePath: inputPath, sourceSnapshot, derivedPaths: [outputPath], toolId: 'krita', toolVersion: result.version, transformation: 'krita-export-raster', metadata: { format: result.format || path.extname(outputPath).slice(1), outputSizeBytes: result.outputSizeBytes } });
    return { project: { id: project.id, name: project.name }, ...result, assetRegistration,
      nextAction: result.passed ? 'Raster asset passed file-signature validation and may proceed to texture import.' : 'Block downstream texture import until Krita export passes its quality gate.' };
  });
  taskEngine.register('material-maker-export', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Material Maker export task requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const inputPath = requireString(input.inputPath, 'inputPath', 512);
    const outputDirectory = requireString(input.outputDirectory, 'outputDirectory', 512);
    const target = input.target == null ? 'Godot' : requireString(input.target, 'target', 100);
    const sourceSnapshot = await captureToolSource(project, inputPath);
    const result = await materialMakerAdapter.exportMaterial({ projectDirectory: project.directory, inputPath, outputDirectory, target });
    diagnostics.add({ component: 'material-maker-adapter', severity: result.passed ? 'info' : 'warning',
      code: result.passed ? 'MATERIAL_MAKER_EXPORT_VALIDATED' : (result.error || 'MATERIAL_MAKER_EXPORT_BLOCKED'),
      projectId: project.id, message: result.passed ? 'Material Maker generated a bounded engine-target material package' : 'Material Maker export did not pass its output quality gate',
      details: { inputPath, outputDirectory, target, passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
    if (!result.passed) throw Object.assign(new Error(result.message || 'Material Maker export did not pass its quality gate'), { code: result.error || 'MATERIAL_MAKER_EXPORT_FAILED' });
    const derivedPaths = (result.files || []).map(file => outputDirectory + '/' + file.relativePath);
    const assetRegistration = await persistToolLineage({ project, sourcePath: inputPath, sourceSnapshot, derivedPaths, toolId: 'material-maker', toolVersion: result.version, transformation: 'material-maker-export-' + target.toLowerCase().replace(/[^a-z0-9]+/g, '-'), metadata: { target, fileCount: result.fileCount, totalBytes: result.totalBytes } });
    return { project: { id: project.id, name: project.name }, ...result, assetRegistration,
      nextAction: 'Import the exported target-specific material package into the matching engine and verify its texture assignments.' };
  });
  taskEngine.register('tracy-inspect-project', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Tracy inspection task requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const result = await tracyAdapter.inspectProject({ projectDirectory: project.directory });
    diagnostics.add({ component: 'tracy-adapter', severity: result.passed ? 'info' : 'warning',
      code: result.passed ? 'TRACY_PROJECT_INSTRUMENTED' : 'TRACY_INTEGRATION_REQUIRED',
      projectId: project.id, message: result.passed ? 'Native project contains Tracy instrumentation markers' : 'Native project is not yet ready for Tracy profiling',
      details: { status: result.status, missingRequirements: result.missingRequirements, nativeSourceCount: result.nativeSourceCount } });
    return { project: { id: project.id, name: project.name }, ...result };
  });
  taskEngine.register('tracy-generate-integration', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Tracy integration task requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const targetName = input.targetName == null ? 'astra_game' : requireString(input.targetName, 'targetName', 100);
    const result = await tracyAdapter.generateIntegration({ projectDirectory: project.directory, targetName });
    diagnostics.add({ component: 'tracy-adapter', severity: 'info', code: 'TRACY_INTEGRATION_OVERLAY_GENERATED',
      projectId: project.id, message: 'Generated a separate Tracy C/C++ integration overlay; project source files were not modified',
      details: { outputDirectory: result.outputDirectory, targetName, modifiesProjectSources: false } });
    return { project: { id: project.id, name: project.name }, ...result };
  });
  taskEngine.register('validate-gltf-asset', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('glTF validation task requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const relativePath = requireString(input.relativePath, 'relativePath', 1024);
    const allowedRoot = await realpath(workspaceRoot);
    const scanRoot = await realpath(project.directory);
    const relativeRoot = path.relative(allowedRoot, scanRoot);
    if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
      throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
    }
    const validation = await modelAssetInspector.validateGltf(scanRoot, relativePath);
    return {
      qualityGate: validation.passed ? 'PASSED' : 'FAILED',
      project: { id: project.id, name: project.name },
      validation,
      nextAction: validation.passed
        ? 'Asset may proceed to downstream import and scene assembly.'
        : 'Block downstream import until the glTF specification errors are corrected.',
    };
  });
  taskEngine.register('playable-game-smoke-test', async ({ task }) => {
    if (!task.project_id) throw Object.assign(new Error('Playable game test requires projectId'), { status: 400 });
    const project = projects.getById(task.project_id);
    if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
    const input = task.input && typeof task.input === 'object' && !Array.isArray(task.input) ? task.input : {};
    const gameId = input.gameId == null ? 'starfall' : requireString(input.gameId, 'gameId', 64);
    const profile = gameTestProfileRegistry.get(gameId);
    if (!profile) throw Object.assign(new Error('No browser test profile is registered for this gameId'), { status: 404 });
    const allowedRoot = await realpath(workspaceRoot);
    const projectRoot = await realpath(project.directory);
    const relativeRoot = path.relative(allowedRoot, projectRoot);
    if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
      throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
    }
    const address = server.address();
    if (!address || typeof address === 'string' || !Number.isInteger(address.port)) {
      throw Object.assign(new Error('A listening local API port is required for browser game testing'), { status: 503 });
    }
    const report = await browserGameTestEngine.runSmokeTest({
      projectDirectory: projectRoot,
      baseUrl: 'http://127.0.0.1:' + address.port,
      gamePath: profile.gamePath,
      startSelector: profile.startSelector,
      canvasSelector: profile.canvasSelector,
      expectedHud: profile.expectedHud,
      gameplayScenario: profile.gameplayScenario,
    });
    return {
      gameId,
      qualityGate: report.passed ? 'PASSED' : 'FAILED',
      report,
      nextAction: report.passed
        ? 'Browser smoke tests passed on desktop and mobile viewports; continue to gameplay, balance, and performance testing.'
        : 'Block game delivery and inspect browser errors, failed requests, HTTP failures, and screenshot evidence.',
    };
  });
  taskEngine.register('project-integrity-check', async ({ task }) => {
    if (!task.project_id) throw new Error('Project-scoped task requires projectId');
    const project = projects.getById(task.project_id);
    if (!project) throw new Error('Project record not found');
    const { loadProjectManifest } = await import('../ProjectSystem/manifest.mjs');
    const manifest = await loadProjectManifest(project.directory);
    if (manifest.id === undefined || manifest.name !== project.name) throw new Error('Project manifest does not match database record');
    return { valid: true, projectId: project.id, manifestId: manifest.id, checkedAt: new Date().toISOString() };
  });

  const server = http.createServer(async (request, response) => {
    const started = Date.now();
    const url = new URL(request.url, `http://${host}:${port}`);
    let status = 200;
    try {
      requireLocalBrowserRequest(request);
      const staticFile = STATIC_FILES.get(url.pathname);
      if (request.method === 'GET' && staticFile) {
        response.writeHead(200, { 'content-type': staticFile[1], 'cache-control': 'no-store' });
        response.end(await readFile(path.join(WEB_ROOT, staticFile[0])));
      } else if (request.method === 'GET' && url.pathname === '/api/v1/health') {
        send(response, 200, { status: 'ok', service: 'AstraGameStudio API', version: 1, database: 'connected', audit: { ...auditHealth } });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/integrations') {
        send(response, 200, await openSourceIntegrations.list());
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/integrations/') && url.pathname.split('/').length === 5) {
        const id = decodeURIComponent(url.pathname.split('/').at(-1));
        const integration = await openSourceIntegrations.get(id);
        if (!integration) throw Object.assign(new Error('Integration not found'), { status: 404 });
        send(response, 200, integration);
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/godot') && url.pathname.split('/').length === 6) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const body = await readJson(request);
        const operation = requireString(body.operation, 'operation', 16);
        const sourceSnapshot = operation === 'export' ? await captureToolSource(project, 'project.godot') : null;
        const result = await godotAdapter.executeProject({
          projectDirectory: project.directory,
          operation,
          preset: body.preset,
          outputPath: body.outputPath,
        });
        if (result.passed && operation === 'export') {
          result.assetRegistration = await persistToolLineage({ project, sourcePath: 'project.godot', sourceSnapshot, derivedPaths: [body.outputPath], toolId: 'godot', toolVersion: result.version || null, transformation: 'godot-project-export', metadata: { preset: body.preset || null, outputPath: body.outputPath } });
        }
        diagnostics.add({ component: 'godot-adapter', severity: result.passed ? 'info' : 'warning',
          code: result.passed ? 'GODOT_OPERATION_COMPLETED' : (result.error || 'GODOT_OPERATION_BLOCKED'),
          projectId: project.id, message: result.passed ? `Godot ${operation} completed` : `Godot ${operation} did not complete`,
          details: { operation, passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
        send(response, result.blocked ? 409 : (result.passed ? 200 : 422), { project: { id: project.id, name: project.name }, result });
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/blender/export-glb') && url.pathname.split('/').length === 7) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const body = await readJson(request);
        const sourceSnapshot = await captureToolSource(project, body.inputPath);
        const result = await blenderAdapter.exportGlb({ projectDirectory: project.directory, inputPath: body.inputPath, outputPath: body.outputPath });
        if (result.passed) result.assetRegistration = await persistToolLineage({ project, sourcePath: body.inputPath, sourceSnapshot, derivedPaths: [body.outputPath], toolId: 'blender', toolVersion: result.version, transformation: 'blender-export-glb', metadata: { outputSizeBytes: result.outputSizeBytes, validation: result.validation || null } });
        diagnostics.add({ component: 'blender-adapter', severity: result.passed ? 'info' : 'warning',
          code: result.passed ? 'BLENDER_GLB_EXPORT_VALIDATED' : (result.error || 'BLENDER_GLB_EXPORT_BLOCKED'),
          projectId: project.id, message: result.passed ? 'Blender GLB export passed Khronos validation' : 'Blender GLB export did not pass its quality gate',
          details: { inputPath: body.inputPath, outputPath: body.outputPath, passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
        send(response, result.blocked ? 409 : (result.passed ? 200 : 422), { project: { id: project.id, name: project.name }, result });
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/krita/export-image') && url.pathname.split('/').length === 7) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const body = await readJson(request);
        const sourceSnapshot = await captureToolSource(project, body.inputPath);
        const result = await kritaAdapter.exportImage({ projectDirectory: project.directory, inputPath: body.inputPath, outputPath: body.outputPath });
        if (result.passed) result.assetRegistration = await persistToolLineage({ project, sourcePath: body.inputPath, sourceSnapshot, derivedPaths: [body.outputPath], toolId: 'krita', toolVersion: result.version, transformation: 'krita-export-raster', metadata: { format: result.format || path.extname(body.outputPath).slice(1), outputSizeBytes: result.outputSizeBytes } });
        diagnostics.add({ component: 'krita-adapter', severity: result.passed ? 'info' : 'warning',
          code: result.passed ? 'KRITA_IMAGE_EXPORT_VALIDATED' : (result.error || 'KRITA_IMAGE_EXPORT_BLOCKED'),
          projectId: project.id, message: result.passed ? 'Krita image export passed raster signature validation' : 'Krita image export did not pass its quality gate',
          details: { inputPath: body.inputPath, outputPath: body.outputPath, passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
        send(response, result.blocked ? 409 : (result.passed ? 200 : 422), { project: { id: project.id, name: project.name }, result });
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/material-maker/export-material') && url.pathname.split('/').length === 7) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const body = await readJson(request);
        const sourceSnapshot = await captureToolSource(project, body.inputPath);
        const result = await materialMakerAdapter.exportMaterial({
          projectDirectory: project.directory, inputPath: body.inputPath,
          outputDirectory: body.outputDirectory, target: body.target == null ? 'Godot' : body.target,
        });
        if (result.passed) {
          const derivedPaths = (result.files || []).map(file => body.outputDirectory + '/' + file.relativePath);
          result.assetRegistration = await persistToolLineage({ project, sourcePath: body.inputPath, sourceSnapshot, derivedPaths, toolId: 'material-maker', toolVersion: result.version, transformation: 'material-maker-export-' + (body.target || 'Godot').toLowerCase().replace(/[^a-z0-9]+/g, '-'), metadata: { target: body.target || 'Godot', fileCount: result.fileCount, totalBytes: result.totalBytes } });
        }
        diagnostics.add({ component: 'material-maker-adapter', severity: result.passed ? 'info' : 'warning',
          code: result.passed ? 'MATERIAL_MAKER_EXPORT_VALIDATED' : (result.error || 'MATERIAL_MAKER_EXPORT_BLOCKED'),
          projectId: project.id, message: result.passed ? 'Material Maker generated a target-specific material package' : 'Material Maker export did not pass its output quality gate',
          details: { inputPath: body.inputPath, outputDirectory: body.outputDirectory, target: body.target || 'Godot', passed: result.passed, blocked: Boolean(result.blocked), error: result.error || null } });
        send(response, result.blocked ? 409 : (result.passed ? 200 : 422), { project: { id: project.id, name: project.name }, result });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/tracy/inspect') && url.pathname.split('/').length === 7) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const result = await tracyAdapter.inspectProject({ projectDirectory: project.directory });
        diagnostics.add({ component: 'tracy-adapter', severity: result.passed ? 'info' : 'warning',
          code: result.passed ? 'TRACY_PROJECT_INSTRUMENTED' : 'TRACY_INTEGRATION_REQUIRED',
          projectId: project.id, message: result.passed ? 'Native project contains Tracy instrumentation markers' : 'Native project is not yet ready for Tracy profiling',
          details: { status: result.status, missingRequirements: result.missingRequirements, nativeSourceCount: result.nativeSourceCount } });
        send(response, 200, { project: { id: project.id, name: project.name }, result });
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/tracy/generate-integration') && url.pathname.split('/').length === 7) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const body = await readJson(request);
        const targetName = body.targetName == null ? 'astra_game' : requireString(body.targetName, 'targetName', 100);
        const result = await tracyAdapter.generateIntegration({ projectDirectory: project.directory, targetName });
        diagnostics.add({ component: 'tracy-adapter', severity: 'info', code: 'TRACY_INTEGRATION_OVERLAY_GENERATED',
          projectId: project.id, message: 'Generated a separate Tracy C/C++ integration overlay; project source files were not modified',
          details: { outputDirectory: result.outputDirectory, targetName, modifiesProjectSources: false } });
        send(response, 201, { project: { id: project.id, name: project.name }, result });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/capabilities') {
        const [items, integration] = await Promise.all([
          capabilityCatalog.listCapabilities(),
          capabilityCatalog.getIntegrationManifest(),
        ]);
        send(response, 200, { items, integration });
      } else if (request.method === 'GET' && /^\/api\/v1\/capabilities\/[^/]+$/.test(url.pathname)) {
        const id = decodeURIComponent(url.pathname.split('/').at(-1));
        const capability = await capabilityCatalog.getCapability(id);
        if (!capability) throw Object.assign(new Error('Capability not found'), { status: 404 });
        send(response, 200, capability);
      } else if (request.method === 'GET' && url.pathname === '/api/v1/workflows') {
        send(response, 200, await capabilityCatalog.listWorkflows());
      } else if (request.method === 'GET' && /^\/api\/v1\/workflows\/[^/]+$/.test(url.pathname)) {
        const id = decodeURIComponent(url.pathname.split('/').at(-1));
        const workflow = await capabilityCatalog.getWorkflow(id);
        if (!workflow) throw Object.assign(new Error('Workflow not found'), { status: 404 });
        send(response, 200, workflow);
      } else if (request.method === 'GET' && url.pathname === '/api/v1/search') {
        const query = requireString(url.searchParams.get('q'), 'q', 200);
        const rawLimit = Number(url.searchParams.get('limit') || 30);
        if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) throw Object.assign(new Error('limit must be between 1 and 100'), { status: 400 });
        send(response, 200, searchEngine.search(query, rawLimit));
      } else if (request.method === 'POST' && url.pathname === '/api/v1/discovery/scan') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const query = body.query == null ? '' : requireString(body.query, 'query', 120);
        const allowedRoot = await realpath(workspaceRoot);
        const scanRoot = await realpath(project.directory);
        const relativeRoot = path.relative(allowedRoot, scanRoot);
        if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
          throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
        }
        const result = await discoveryEngine.scan(scanRoot, { query });
        send(response, 200, { project: { id: project.id, name: project.name }, ...result });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/discovery/inspect-model') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const relativePath = validateAssetPath(body.relativePath);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const allowedRoot = await realpath(workspaceRoot);
        const scanRoot = await realpath(project.directory);
        const relativeRoot = path.relative(allowedRoot, scanRoot);
        if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
          throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
        }
        const inspected = await modelAssetInspector.inspect(scanRoot, relativePath);
        send(response, 200, { project: { id: project.id, name: project.name }, model: inspected });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/discovery/validate-model') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const relativePath = validateAssetPath(body.relativePath);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const allowedRoot = await realpath(workspaceRoot);
        const scanRoot = await realpath(project.directory);
        const relativeRoot = path.relative(allowedRoot, scanRoot);
        if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
          throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
        }
        const validation = await modelAssetInspector.validateGltf(scanRoot, relativePath);
        send(response, 200, { project: { id: project.id, name: project.name }, validation });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/discovery/preview-geometry') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const relativePath = validateAssetPath(body.relativePath);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const allowedRoot = await realpath(workspaceRoot);
        const scanRoot = await realpath(project.directory);
        const relativeRoot = path.relative(allowedRoot, scanRoot);
        if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
          throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
        }
        const extension = path.extname(relativePath).toLowerCase();
        const preview = ['.glb', '.gltf'].includes(extension)
          ? await modelAssetInspector.previewGltf(scanRoot, relativePath)
          : extension === '.stl'
            ? await modelAssetInspector.previewStl(scanRoot, relativePath)
            : await modelAssetInspector.previewObj(scanRoot, relativePath);
        send(response, 200, { project: { id: project.id, name: project.name }, preview });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/discovery/register') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const allowedRoot = await realpath(workspaceRoot);
        const scanRoot = await realpath(project.directory);
        const relativeRoot = path.relative(allowedRoot, scanRoot);
        if (!relativeRoot || relativeRoot === '..' || relativeRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeRoot)) {
          throw Object.assign(new Error('Project directory is outside the configured workspace'), { status: 403 });
        }
        const inventory = await discoveryEngine.scan(scanRoot);
        const extracted = [];
        const rejectedAssets = [];
        let gltfValidated = 0;
        for (const file of inventory.files) {
          if (['.gltf', '.glb'].includes(file.extension)) {
            try {
              const validation = await modelAssetInspector.validateGltf(scanRoot, file.path);
              gltfValidated += 1;
              if (!validation.passed) {
                rejectedAssets.push({ path: file.path, qualityGate: 'FAILED', issues: validation.issues, messages: validation.messages });
                continue;
              }
            } catch (error) {
              rejectedAssets.push({ path: file.path, qualityGate: 'FAILED', error: error.message || 'GLTF_VALIDATION_FAILED' });
              continue;
            }
          }
          extracted.push(await assetMetadataExtractor.extract(scanRoot, file));
        }
        const sync = assets.upsertDiscovered(projectId, extracted);
        send(response, 200, {
          project: { id: project.id, name: project.name },
          ...sync,
          qualityGate: { gltfValidated, rejected: rejectedAssets.length, passed: rejectedAssets.length === 0 },
          rejectedAssets,
          scannedFiles: inventory.scannedFiles,
          truncated: inventory.truncated,
        });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/history/versions') && url.pathname.split('/').length === 7) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const versions = scenes.historyVersions(projectId, sceneId, Number(url.searchParams.get('limit') || 100));
        if (!versions) throw Object.assign(new Error('Scene not found'), { status:404 });
        send(response, versions.valid ? 200 : 409, versions);
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/history/diff') && url.pathname.split('/').length === 7) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const diff = scenes.historyDiff(projectId, sceneId, Number(url.searchParams.get('fromRevision')), Number(url.searchParams.get('toRevision')));
        if (!diff) throw Object.assign(new Error('Scene not found'), { status:404 });
        send(response, diff.valid ? 200 : 409, diff);
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/history/restore') && url.pathname.split('/').length === 7) {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const revision = body.revision;
        const expectedRevision = body.expectedRevision;
        const transactionId = body.transactionId == null ? randomUUID() : requireString(body.transactionId, 'transactionId', 100);
        const restored = scenes.restoreVersion({ projectId, id:sceneId, revision, expectedRevision, transactionId });
        if (!restored) throw Object.assign(new Error('Scene not found'), { status:404 });
        send(response, 200, { scene:restored, history:scenes.historyState(projectId,sceneId) });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/history') && url.pathname.split('/').length === 6) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const history = scenes.historyState(projectId, sceneId);
        if (!history) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, history);
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/history') && url.pathname.split('/').length === 6) {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const action = requireString(body.action, 'action', 10);
        const expectedRevision = body.expectedRevision;
        const transactionId = body.transactionId == null ? randomUUID() : requireString(body.transactionId, 'transactionId', 100);
        const changed = scenes.historyAction({ projectId, id:sceneId, action, expectedRevision, transactionId });
        if (!changed) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { scene:changed, history:scenes.historyState(projectId, sceneId) });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/recovery') && url.pathname.split('/').length === 6) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const recovery = scenes.recovery(projectId, sceneId);
        if (!recovery) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, recovery);
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/recovery') && url.pathname.split('/').length === 6) {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const expectedRevision = body.expectedRevision;
        const transactionId = body.transactionId == null ? randomUUID() : requireString(body.transactionId, 'transactionId', 100);
        const restored = scenes.restoreRecovery({ projectId, id:sceneId, expectedRevision, transactionId });
        if (!restored) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { scene:restored, recovery:scenes.recovery(projectId, sceneId) });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/replay') && url.pathname.split('/').length === 6) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const replay = scenes.replay(projectId, sceneId);
        if (!replay) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, replay.valid ? 200 : 409, replay);
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/transactions') && url.pathname.split('/').length === 6) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const history = scenes.history(projectId, sceneId, 100);
        if (!history) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { items: history, integrity: scenes.verifyHistory(projectId, sceneId) });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/scenes') {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        send(response, 200, { items: scenes.list(projectId) });
      } else if (request.method === 'GET' && /^\/api\/v1\/scenes\/[^/]+$/.test(url.pathname)) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/').pop();
        const scene = scenes.get(projectId, sceneId);
        if (!scene) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { scene });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/scenes') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const name = requireString(body.name, 'name', 80);
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const scene = validateSceneDocument(body.scene);
        const transactionId = body.transactionId == null ? randomUUID() : requireString(body.transactionId, 'transactionId', 100);
        const saved = scenes.save({ projectId, name, scene, transactionId, operationJournal: body.operationJournal });
        send(response, 201, { scene: saved });
      } else if (request.method === 'PUT' && /^\/api\/v1\/scenes\/[^/]+$/.test(url.pathname)) {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const name = requireString(body.name, 'name', 80);
        const sceneId = url.pathname.split('/').pop();
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const scene = validateSceneDocument(body.scene);
        const expectedRevision = body.expectedRevision;
        const transactionId = requireString(body.transactionId, 'transactionId', 100);
        const saved = scenes.save({ projectId, id: sceneId, name, scene, expectedRevision, transactionId, operationJournal: body.operationJournal });
        if (!saved) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { scene: saved });
      } else if (request.method === 'GET' && /^\/api\/v1\/games\/[a-z0-9-]+\/production-readiness$/.test(url.pathname)) {
        const gameId = url.pathname.split('/')[4];
        const manifestPaths = { starfall: '../../Games/FirstPlayable/game.json', 'coin-catcher': '../../Games/CoinCatcher/game.json', afterfall: '../../Games/Afterfall/game.json', 'afterfall-3d': '../../Games/Afterfall3D/game.json' };
        const relativeManifest = manifestPaths[gameId];
        if (!relativeManifest) throw Object.assign(new Error('Game not found'), { status: 404 });
        const manifest = JSON.parse((await readFile(path.resolve(HERE, relativeManifest), 'utf8')).replace(String.fromCharCode(0xFEFF), ''));
        if (manifest.id !== gameId) throw Object.assign(new Error('Game manifest identity mismatch'), { status: 500 });
        let engineAvailable = false;
        let detectedRuntime = null;
        if (manifest.runtime === 'unreal-5') {
          const installations = await engines.discover();
          engineAvailable = installations.some(item => item.status === 'editor-found');
          detectedRuntime = engineAvailable ? 'unreal-5' : null;
        } else if (manifest.runtime === 'godot-4') {
          const integration = await openSourceIntegrations.get('godot');
          const executable = await openSourceIntegrations.resolveExecutable('godot');
          engineAvailable = integration?.executableFound === true && Boolean(executable?.path);
          detectedRuntime = engineAvailable ? 'godot-4' : null;
        }

        const result = gameProductionReadinessGate.evaluate({ manifest, evidence: {}, engine: { available: engineAvailable, validated: false, runtime: detectedRuntime } });
        diagnostics.add({ component: 'game-production-readiness', severity: result.productionReady ? 'info' : 'warning', code: result.productionReady ? 'GAME_PRODUCTION_GATE_PASSED' : 'GAME_PRODUCTION_GATE_BLOCKED', message: result.productionReady ? 'Game passed the production readiness policy' : 'Game is blocked from production release', details: { gameId, blockerCount: result.blockerCount, findings: result.findings } });
        send(response, 200, { readiness: result });      } else if (request.method === 'GET' && url.pathname === '/api/v1/games') {
        const manifestPaths = ['../../Games/FirstPlayable/game.json', '../../Games/CoinCatcher/game.json', '../../Games/Afterfall/game.json', '../../Games/Afterfall3D/game.json'];
        const manifests = await Promise.all(manifestPaths.map(async relative => JSON.parse((await readFile(path.resolve(HERE, relative), 'utf8')).replace(String.fromCharCode(0xFEFF), ''))));
        const expected = new Map([['starfall', '/game/'], ['coin-catcher', '/coin-catcher/'], ['afterfall', '/afterfall/'], ['afterfall-3d', '/afterfall-3d/']]);
        if (manifests.length !== expected.size || manifests.some(manifest => !manifest || expected.get(manifest.id) !== manifest.entry)) throw Object.assign(new Error('Game manifest registry is invalid'), { status: 500 });
        send(response, 200, { items: manifests });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/projects') {
        send(response, 200, { items: projects.list() });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/projects') {
        const body = await readJson(request);
        const projectName = requireString(body.name, 'name', 64);
        const created = await createProjectWorkspace(workspaceRoot, { name: projectName, engineVersion: body.engineVersion ?? null, targets: body.targets ?? ['Windows', 'Android'] });
        try {
          const record = projects.create({ name: created.manifest.name, directory: created.directory, engineVersion: created.manifest.engine.version });
          send(response, 201, { project: record, manifest: created.manifest });
        } catch (error) {
          let cleanup = 'completed';
          let cleanupError = null;
          try { await removeCreatedProjectWorkspace(created.directory, created.manifest.id); }
          catch (failure) { cleanup = 'incomplete'; cleanupError = failure.message; }
          try {
            diagnostics.add({ component: 'project-system', severity: 'error', code: 'PROJECT_INDEX_FAILED',
              message: cleanup === 'completed' ? 'Project registration failed; temporary workspace was rolled back' : 'Project registration failed; workspace requires recovery',
              details: { directory: created.directory, reason: error.message, cleanup, cleanupError } });
          } catch { /* Preserve the original failure; API audit is the secondary record. */ }
          throw error;
        }
      } else if (request.method === 'GET' && url.pathname === '/api/v1/engines/unreal') {
        const found = await engines.discover();
        for (const item of found) engineRecords.upsert({ version: item.version, installPath: item.installPath,
          validationStatus: item.status === 'editor-found' ? 'valid' : 'invalid', validation: { status: item.status } });
        send(response, 200, { items: found });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/diagnostics/run') {
        const found = await engines.discover();
        for (const item of found) engineRecords.upsert({ version: item.version, installPath: item.installPath,
          validationStatus: item.status === 'editor-found' ? 'valid' : 'invalid', validation: { status: item.status } });
        const record = diagnostics.add({ component: 'unreal-discovery', severity: found.length ? 'info' : 'warning',
          code: found.length ? 'UNREAL_INSTALLATIONS_FOUND' : 'UNREAL_NOT_DETECTED',
          message: found.length ? `Found ${found.length} Unreal installation(s)` : 'No Unreal Engine installation detected',
          details: { installations: found } });
        send(response, 200, { diagnostic: record, installations: found });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/engines/unreal/launch') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        if (!body.installPath || typeof body.installPath !== 'string') throw Object.assign(new Error('installPath is required'), { status: 400 });
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const { loadProjectManifest } = await import('../ProjectSystem/manifest.mjs');
        const manifest = await loadProjectManifest(project.directory);
        if (manifest.name !== project.name) throw Object.assign(new Error('Project manifest does not match database record'), { status: 409 });
        const approvedInstallation = engineRecords.list().find(item => path.resolve(item.install_path).toLowerCase() === path.resolve(body.installPath).toLowerCase() && item.validation_status === 'valid');
        if (!approvedInstallation) throw Object.assign(new Error('Engine installation was not discovered and validated by this platform'), { status: 403 });
        const launched = await engines.launchProject({ installPath: approvedInstallation.install_path, projectDirectory: project.directory });
        const record = diagnostics.add({ component: 'unreal-launcher', severity: 'info', code: 'UNREAL_PROJECT_LAUNCH_REQUESTED',
          projectId: project.id, message: `Launched ${project.name} in Unreal Editor`,
          details: { editorPath: launched.editorPath, projectPath: launched.projectPath, pid: launched.pid } });
        send(response, 200, { launched, diagnostic: record });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/database/backup') {
        const backup = await databaseBackups.createBackup(database);
        send(response, 201, { backup: { manifest: backup.manifest, manifestPath: backup.manifestPath } });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/diagnostics') {
        send(response, 200, { items: diagnostics.list(url.searchParams.get('projectId'), 100) });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/engine-installations') {
        send(response, 200, { items: engineRecords.list() });
      } else if (request.method === 'POST' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.endsWith('/assets/orchestrate') && url.pathname.split('/').length === 7) {
        const projectId = decodeURIComponent(url.pathname.split('/')[4]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const body = await readJson(request);
        const pipeline = await assetOrchestrator.run({ project, stages: body.stages, runId: body.runId, resume: body.resume === true, retryFailed: body.retryFailed === true });
        for (const stage of pipeline.stages) {
          diagnostics.add({ component: 'universal-asset-orchestrator',
            severity: stage.status === 'passed' ? 'info' : (stage.status === 'skipped' ? 'warning' : 'error'),
            code: stage.error?.code || ('ASSET_PIPELINE_STAGE_' + stage.status.toUpperCase()),
            projectId: project.id,
            message: `Pipeline stage ${stage.id}: ${stage.status}`,
            details: { runId: pipeline.runId, stageId: stage.id, stageType: stage.type, status: stage.status, error: stage.error || null },
          });
        }
        send(response, pipeline.status === 'completed' ? 200 : 422, { pipeline });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/projects/') && url.pathname.includes('/assets/pipelines/') && url.pathname.split('/').length === 8) {
        const segments = url.pathname.split('/');
        const projectId = decodeURIComponent(segments[4]);
        const runId = decodeURIComponent(segments[7]);
        const project = projects.getById(projectId);
        if (!project) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const pipeline = assetPipelineJournal.getRun(runId);
        if (!pipeline || pipeline.project_id !== projectId) throw Object.assign(new Error('Pipeline run not found'), { status: 404 });
        send(response, 200, { pipeline });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/assets/versions') {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const relativePath = validateAssetPath(url.searchParams.get('relativePath'));
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const versions = assets.listVersions(projectId, relativePath);
        if (versions === null) throw Object.assign(new Error('Asset not found'), { status: 404 });
        send(response, 200, { items: versions });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/assets/lineage') {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        send(response, 200, { items: assets.listLineage(projectId) });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/assets/lineage') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        const sourcePath = validateAssetPath(body.sourcePath);
        const derivedPath = validateAssetPath(body.derivedPath);
        const transformation = requireString(body.transformation, 'transformation', 120);
        const toolId = requireString(body.toolId, 'toolId', 80);
        const toolVersion = body.toolVersion == null ? null : requireString(body.toolVersion, 'toolVersion', 100);
        const metadata = body.metadata === undefined ? {} : body.metadata;
        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw Object.assign(new Error('metadata must be a JSON object'), { status: 400 });
        const lineage = assets.recordLineage({ projectId, sourcePath, derivedPath, transformation, toolId, toolVersion, metadata });
        send(response, lineage.created ? 201 : 200, { lineage });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/assets') {
        const projectId = url.searchParams.get('projectId');
        if (!projectId) throw Object.assign(new Error('projectId query parameter is required'), { status: 400 });
        send(response, 200, { items: assets.list(projectId) });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/assets') {
        const body = await readJson(request);
        const projectId = requireString(body.projectId, 'projectId', 64);
        const relativePath = validateAssetPath(body.relativePath);
        const assetType = requireString(body.assetType, 'assetType', 120);
        if (!projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        if (body.metadata !== undefined && (!body.metadata || typeof body.metadata !== 'object' || Array.isArray(body.metadata))) throw Object.assign(new Error('metadata must be a JSON object'), { status: 400 });
        if (body.metadata?.integrity !== undefined) throw Object.assign(new Error('Asset integrity metadata is assigned only by verified project discovery'), { status: 400, code: 'ASSET_INTEGRITY_SERVER_MANAGED' });
        send(response, 201, { asset: assets.create({ projectId, relativePath, assetType, metadata: body.metadata }) });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/plugins') {
        send(response, 200, { items: plugins.list(url.searchParams.get('projectId')) });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/plugins') {
        const body = await readJson(request);
        const pluginKey = requireString(body.pluginKey, 'pluginKey', 160);
        if (typeof body.enabled !== 'boolean') throw Object.assign(new Error('enabled must be boolean'), { status: 400 });
        const projectId = body.projectId == null ? null : requireString(body.projectId, 'projectId', 64);
        if (projectId && !projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        if (body.config !== undefined && (!body.config || typeof body.config !== 'object' || Array.isArray(body.config))) throw Object.assign(new Error('config must be a JSON object'), { status: 400 });
        send(response, 200, { plugin: plugins.setEnabled({ ...body, projectId, pluginKey }) });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/tasks') {
        send(response, 200, { items: tasks.list(url.searchParams.get('projectId')) });
      } else if (request.method === 'POST' && url.pathname === '/api/v1/tasks') {
        const body = await readJson(request);
        const title = requireString(body.title, 'title', 200);
        const taskType = requireString(body.taskType, 'taskType', 64);
        const projectId = body.projectId == null ? null : requireString(body.projectId, 'projectId', 64);
        if (projectId && !projects.getById(projectId)) throw Object.assign(new Error('Project record not found'), { status: 404 });
        if (body.input !== undefined && (!body.input || typeof body.input !== 'object' || Array.isArray(body.input))) throw Object.assign(new Error('input must be a JSON object'), { status: 400 });
        send(response, 201, { task: tasks.create({ projectId, title, taskType, input: body.input }) });
      } else if (request.method === 'POST' && /^\/api\/v1\/tasks\/[^/]+\/execute$/.test(url.pathname)) {
        const taskId = url.pathname.split('/')[4];
        const result = await taskEngine.execute(taskId);
        send(response, result.status === 'failed' ? 422 : 200, result);
      } else if (request.method === 'GET' && url.pathname === '/api/v1/agent-runs') {
        const taskId = url.searchParams.get('taskId');
        if (!taskId) throw Object.assign(new Error('taskId query parameter is required'), { status: 400 });
        send(response, 200, { items: agents.list(taskId) });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/settings') {
        const key = url.searchParams.get('key');
        send(response, 200, key ? { setting: settings.get(key) } : { error: 'QUERY_REQUIRED', message: 'key query parameter is required' });
      } else if (request.method === 'PUT' && url.pathname === '/api/v1/settings') {
        const body = await readJson(request);
        const key = requireString(body.key, 'key', 120);
        if (!Object.hasOwn(body, 'value')) throw Object.assign(new Error('value is required'), { status: 400 });
        send(response, 200, { setting: settings.set(key, body.value) });
      } else {
        status = 404;
        send(response, 404, { error: 'NOT_FOUND', message: 'API route not found' });
      }
    } catch (error) {
      status = error.status || (error instanceof TypeError ? 400 : 500);
      if (!response.headersSent) send(response, status, {
        error: status >= 500 ? 'INTERNAL_ERROR' : (error.code || 'REQUEST_ERROR'),
        message: status >= 500 ? 'An internal error occurred. Check local diagnostics.' : error.message,
        ...(error.expectedRevision !== undefined ? { expectedRevision: error.expectedRevision } : {}),
        ...(error.currentRevision !== undefined ? { currentRevision: error.currentRevision } : {}),
      });
      else response.destroy(error);
    } finally {
      try {
        db.prepare('INSERT INTO api_audit(id,method,route,status_code,duration_ms,created_at) VALUES(?,?,?,?,?,?)')
          .run(randomUUID(), request.method, url.pathname, status, Date.now() - started, new Date().toISOString());
      } catch (error) {
        await recordAuditFailure(error, request, url, status, started);
      }
    }
  });

  return {
    server, database,
    async listen() {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
      return server.address();
    },
    async close() { await new Promise(resolve => server.close(resolve)); database.close(); },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await createAstraApi();
  const address = await app.listen();
  console.log(`AstraGameStudio UI + API: http://${address.address}:${address.port}`);
  console.log('Local-only binding enabled; API is not exposed to the network.');
}
