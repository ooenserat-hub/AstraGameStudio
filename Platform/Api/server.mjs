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
import { AssetRepository, PluginRepository, TaskRepository, AgentRunRepository, EngineInstallationRepository, SettingsRepository } from '../Database/repositories/domain-repositories.mjs';
import { SceneRepository } from '../Database/repositories/scene-repository.mjs';
import { validateHierarchy } from '../../Games/SceneRuntime/scene-hierarchy.mjs';
import { createProjectWorkspace, removeCreatedProjectWorkspace } from '../ProjectSystem/workspace.mjs';
import { UnrealEngineDiscovery } from '../Engines/unreal-discovery.mjs';
import { TaskExecutionEngine } from '../Engines/task-execution-engine.mjs';
import { LocalSearchEngine } from '../Engines/local-search-engine.mjs';
import { ProjectDiscoveryEngine } from '../Engines/project-discovery-engine.mjs';
import { AssetMetadataExtractor } from '../Engines/asset-metadata-extractor.mjs';
import { ModelAssetInspector } from '../Engines/model-asset-inspector.mjs';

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
  ['/screens/assets.mjs', ['screens/assets.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/tasks.mjs', ['screens/tasks.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/plugins.mjs', ['screens/plugins.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/settings.mjs', ['screens/settings.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/games.mjs', ['screens/games.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/search.mjs', ['screens/search.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/discovery.mjs', ['screens/discovery.mjs', 'text/javascript; charset=utf-8']],
  ['/screens/scene-studio.mjs', ['screens/scene-studio.mjs', 'text/javascript; charset=utf-8']],
  ['/game/', ['../../Games/FirstPlayable/index.html', 'text/html; charset=utf-8']],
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

export async function createAstraApi({ databasePath = path.join(DEFAULT_DATA, 'astra.sqlite'),
  workspaceRoot = DEFAULT_WORKSPACE, host = '127.0.0.1', port = 8790 } = {}) {
  await mkdir(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseConnection(databasePath);
  await database.migrate();
  const db = database.db;
  const databaseBackups = new DatabaseBackupManager({ databasePath, backupDirectory: path.join(path.dirname(databasePath), 'backups') });
  const projects = new ProjectRepository(db);
  const diagnostics = new DiagnosticsRepository(db);
  const assets = new AssetRepository(db);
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
        for (const file of inventory.files) extracted.push(await assetMetadataExtractor.extract(scanRoot, file));
        const sync = assets.upsertDiscovered(projectId, extracted);
        send(response, 200, { project: { id: project.id, name: project.name }, ...sync, scannedFiles: inventory.scannedFiles, truncated: inventory.truncated });
      } else if (request.method === 'GET' && url.pathname.startsWith('/api/v1/scenes/') && url.pathname.endsWith('/transactions') && url.pathname.split('/').length === 6) {
        const projectId = requireString(url.searchParams.get('projectId'), 'projectId', 64);
        const sceneId = url.pathname.split('/')[4];
        const history = scenes.history(projectId, sceneId, 100);
        if (!history) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { items: history });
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
        const saved = scenes.save({ projectId, name, scene, transactionId });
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
        const saved = scenes.save({ projectId, id: sceneId, name, scene, expectedRevision, transactionId });
        if (!saved) throw Object.assign(new Error('Scene not found'), { status: 404 });
        send(response, 200, { scene: saved });
      } else if (request.method === 'GET' && url.pathname === '/api/v1/games') {
        const manifestPath = path.resolve(HERE, '../../Games/FirstPlayable/game.json');
        const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
        if (!manifest || manifest.id !== 'starfall' || manifest.entry !== '/game/') throw Object.assign(new Error('Game manifest is invalid'), { status: 500 });
        send(response, 200, { items: [manifest] });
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
