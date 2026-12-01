import { access, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

const execFileAsync = promisify(execFile);
const TOOL_DEFINITIONS = Object.freeze([
  { id: 'godot', name: 'Godot Engine', category: 'game-engine', repository: 'https://github.com/godotengine/godot', license: 'MIT', envExecutable: 'ASTRA_GODOT_EXECUTABLE', executables: ['godot.exe', 'godot4.exe', 'godot'], versionArgs: ['--version'], roots: ['ProgramFiles/Godot', 'ProgramFiles/Godot Engine', 'LOCALAPPDATA/Programs/Godot'], supports: ['2d', '3d', 'project-create', 'headless-import', 'export'], notes: 'Independent optional engine; does not replace the existing Unreal Engine direction.' },
  { id: 'blender', name: 'Blender', category: '3d-content-tool', repository: 'https://projects.blender.org/blender/blender', license: 'GPL-3.0-or-later', executables: ['blender.exe', 'blender'], versionArgs: ['--version'], roots: ['ProgramFiles/Blender Foundation', 'ProgramFilesX86/Blender Foundation', 'LOCALAPPDATA/Programs/Blender Foundation'], enumerateChildren: true, supports: ['3d-modeling', 'uv', 'materials', 'animation', 'background-python', 'gltf-export'], notes: 'External process integration; source and .blend files remain user-owned.' },
  { id: 'krita', name: 'Krita', category: '2d-content-tool', repository: 'https://invent.kde.org/graphics/krita', license: 'GPL version 3 (SPDX qualifier pending)', executables: ['krita.exe', 'krita'], versionArgs: ['--version'], roots: ['ProgramFiles/Krita (x64)', 'ProgramFiles/Krita', 'LOCALAPPDATA/Programs/Krita'], supports: ['2d-art', 'textures', 'sprites', 'image-export'], notes: 'External process integration; automation is limited to supported command-line behavior.' },
  { id: 'material-maker', name: 'Material Maker', category: 'material-authoring-tool', repository: 'https://github.com/RodZill4/material-maker', license: 'MIT', executables: ['MaterialMaker.exe', 'material-maker.exe', 'material-maker'], roots: ['ProgramFiles/Material Maker', 'LOCALAPPDATA/Programs/Material Maker'], supports: ['procedural-materials', 'node-graphs', 'texture-export'], notes: 'Runtime and export capabilities depend on the installed release and its Godot requirements.' },
  { id: 'tracy', name: 'Tracy Profiler', category: 'performance-profiler', repository: 'https://github.com/wolfpld/tracy', license: 'BSD-3-Clause', executables: ['tracy-profiler.exe', 'tracy.exe', 'tracy-profiler'], roots: ['ProgramFiles/Tracy', 'LOCALAPPDATA/Programs/Tracy'], supports: ['native-c-cpp-instrumentation', 'cmake-integration', 'cpu-profiling', 'frame-timing', 'instrumented-client-analysis', 'localhost-viewer'], notes: 'Profiler presence alone does not provide application instrumentation or prove GPU profiling; Astra generates a separate native C/C++ integration overlay and does not instrument JavaScript.' },
  { id: 'playwright', name: 'Playwright', category: 'automated-qa', repository: 'https://github.com/microsoft/playwright', license: 'Apache-2.0', internalPath: 'Integrations/PlaywrightCore/package/package.json', entryPath: 'Integrations/PlaywrightCore/package/index.mjs', supports: ['browser-automation', 'keyboard-mouse-touch', 'screenshots', 'traces', 'web-game-tests'], notes: 'Uses the pinned local Playwright Core integration; browser availability is reported separately.' },
]);

async function isFile(candidate) {
  try { const info = await stat(candidate); return info.isFile(); } catch { return false; }
}

function envRoot(env, key, fallback) {
  return env[key] || fallback;
}

export class OpenSourceIntegrationRegistry {
  constructor({ repositoryRoot = path.resolve(MODULE_DIR, '../..'), env = process.env, probeVersions = true } = {}) {
    this.repositoryRoot = path.resolve(repositoryRoot);
    this.env = env;
    this.probeVersions = probeVersions;
    this.provenancePromise = null;
  }

  async provenanceFor(id) {
    if (!this.provenancePromise) {
      const manifestPath = path.join(this.repositoryRoot, 'Integrations', 'open-source-provenance.json');
      this.provenancePromise = readFile(manifestPath, 'utf8')
        .then(source => JSON.parse(source))
        .then(manifest => new Map((manifest.components || []).map(item => [item.id, item])))
        .catch(() => new Map());
    }
    const item = (await this.provenancePromise).get(id);
    if (!item) return null;
    return {
      version: item.version || null,
      sourceTag: item.sourceTag || null,
      sourceTagObject: item.sourceTagObject || null,
      sourceVersion: item.sourceVersion || null,
      sourceCommit: item.sourceCommit || null,
      sourcePinned: item.sourcePinned === true && /^[a-f0-9]{40}$/i.test(item.sourceCommit || ''),
      vendored: item.vendored === true,
      integrationMode: item.integrationMode || null,
      licenseAuditStatus: item.licenseAuditStatus || 'not-reviewed',
      releaseChannel: item.releaseChannel || null,
      pinNote: item.pinNote || null,
      hostCompatibilityNotes: item.hostCompatibilityNotes || null
    };
  }

  async attachProvenance(definition, result) {
    return { ...result, provenance: await this.provenanceFor(definition.id) };
  }

  async candidateDirectories(definition) {
    const directories = [];
    for (const item of (this.env.PATH || '').split(path.delimiter).filter(Boolean)) directories.push(item);
    const roots = {
      ProgramFiles: envRoot(this.env, 'ProgramFiles', 'C:\\Program Files'),
      ProgramFilesX86: envRoot(this.env, 'ProgramFiles(x86)', 'C:\\Program Files (x86)'),
      LOCALAPPDATA: envRoot(this.env, 'LOCALAPPDATA', path.join(this.env.USERPROFILE || '', 'AppData', 'Local')),
    };
    for (const relative of definition.roots || []) {
      const [rootKey, ...segments] = relative.split('/');
      const root = roots[rootKey];
      if (!root) continue;
      const base = path.join(root, ...segments);
      directories.push(base, path.join(base, 'bin'));
      if (definition.enumerateChildren) {
        try {
          for (const entry of await readdir(base, { withFileTypes: true })) {
            if (entry.isDirectory() && !entry.isSymbolicLink()) directories.push(path.join(base, entry.name));
          }
        } catch { /* optional install root */ }
      }
    }
    return [...new Set(directories.map(value => path.resolve(value)))];
  }

async resolveExternal(definition) {
    const configuredExecutable = definition.envExecutable ? this.env[definition.envExecutable] : null;
    if (typeof configuredExecutable === 'string' && configuredExecutable.trim() && await isFile(path.resolve(configuredExecutable))) {
      return { path: path.resolve(configuredExecutable), source: 'environment-override' };
    }
    const directories = await this.candidateDirectories(definition);
    for (const directory of directories) {
      for (const executable of definition.executables) {
        const candidate = path.join(directory, executable);
        if (await isFile(candidate)) {
          return { path: candidate, source: (this.env.PATH || '').split(path.delimiter).some(item => path.resolve(item || '.') === directory) ? 'PATH' : 'known-location' };
        }
      }
    }
    return null;
  }

  async probeVersion(executable, args) {
    if (!this.probeVersions || !args?.length) return { version: null, probe: 'not-run' };
    try {
      const result = await execFileAsync(executable, args, { timeout: 2500, windowsHide: true, maxBuffer: 32 * 1024 });
      const output = String(result.stdout || result.stderr || '').split(/\r?\n/).map(line => line.trim()).find(Boolean) || '';
      return { version: output.slice(0, 120) || null, probe: 'passed' };
    } catch (error) {
      return { version: null, probe: error?.killed ? 'timeout' : 'unavailable' };
    }
  }

  async inspectOne(definition) {
    if (definition.id === 'playwright') {
      const manifestPath = path.join(this.repositoryRoot, definition.internalPath);
      const entryPath = path.join(this.repositoryRoot, definition.entryPath);
      let version = null;
      let runtimeReady = await isFile(entryPath);
      try { version = JSON.parse(await readFile(manifestPath, 'utf8')).version || null; } catch { runtimeReady = false; }
      const browserCandidates = [
        path.join(this.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(this.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(this.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ];
      let browserAvailable = false;
      for (const candidate of browserCandidates) if (await isFile(candidate)) { browserAvailable = true; break; }
      return this.attachProvenance(definition, { id: definition.id, name: definition.name, category: definition.category, repository: definition.repository, license: definition.license, status: runtimeReady ? 'ready' : 'not-installed', installation: runtimeReady ? 'vendored-in-repository' : 'missing-local-runtime', version, executableFound: runtimeReady, detectionSource: runtimeReady ? 'vendored' : null, browserAvailable, supports: definition.supports, notes: definition.notes });
    }

    const found = await this.resolveExternal(definition);
    if (!found) return this.attachProvenance(definition, { id: definition.id, name: definition.name, category: definition.category, repository: definition.repository, license: definition.license, status: 'not-installed', installation: 'not-found', version: null, executableFound: false, detectionSource: null, supports: definition.supports, notes: definition.notes });
    const probe = await this.probeVersion(found.path, definition.versionArgs);
    return this.attachProvenance(definition, { id: definition.id, name: definition.name, category: definition.category, repository: definition.repository, license: definition.license, status: 'ready', installation: 'external-runtime-found', version: probe.version, versionProbe: probe.probe, executableFound: true, executableName: path.basename(found.path), detectionSource: found.source, supports: definition.supports, notes: definition.notes });
  }

  async list() {
    const items = await Promise.all(TOOL_DEFINITIONS.map(definition => this.inspectOne(definition)));
    const ready = items.filter(item => item.status === 'ready').length;
    return { schemaVersion: 1, generatedAt: new Date().toISOString(), mode: 'local-first', items, summary: { total: items.length, ready, notInstalled: items.length - ready } };
  }

  async get(id) {
    if (typeof id !== 'string') return null;
    const definition = TOOL_DEFINITIONS.find(item => item.id === id);
    return definition ? this.inspectOne(definition) : null;
  }

  async resolveExecutable(id) {
    if (typeof id !== 'string') return null;
    const definition = TOOL_DEFINITIONS.find(item => item.id === id);
    if (!definition || definition.id === 'playwright') return null;
    return this.resolveExternal(definition);
  }
}

export const OPEN_SOURCE_INTEGRATION_DEFINITIONS = TOOL_DEFINITIONS;

