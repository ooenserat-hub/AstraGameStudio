import { access, lstat, mkdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OpenSourceIntegrationRegistry } from './open-source-integration-registry.mjs';

const execFileAsync = promisify(execFile);
const MAX_TIMEOUT_MS = 10 * 60 * 1000;

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function safeProjectRelativePath(value, field) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || value.includes('\\') || value.includes('\0') ||
      path.posix.isAbsolute(value) || /^[a-zA-Z]:/.test(value) || value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw requestError(`Invalid ${field}; expected a safe project-relative path`);
  }
  return value;
}

async function createSafeOutputParent(projectDirectory, outputRelative) {
  const parentRelative = path.dirname(outputRelative);
  const segments = parentRelative === '.' ? [] : parentRelative.split(path.sep);
  let current = projectDirectory;
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw requestError('Export output parent contains a symbolic link or non-directory component', 403);
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      try { await mkdir(current); } catch (createError) {
        if (createError?.code !== 'EEXIST') throw createError;
      }
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw requestError('Export output parent contains a symbolic link or non-directory component', 403);
      }
    }
    const resolved = await realpath(current);
    const relative = path.relative(projectDirectory, resolved);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw requestError('Export output resolves outside the project through a symbolic link', 403);
    }
  }
  return current;
}

export class GodotEngineAdapter {
  constructor({ workspaceRoot, registry = new OpenSourceIntegrationRegistry(), execute = execFileAsync, timeoutMs = 120000 } = {}) {
    if (!workspaceRoot) throw new TypeError('workspaceRoot is required');
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.registry = registry;
    this.execute = execute;
    this.timeoutMs = Math.min(Math.max(Number(timeoutMs) || 120000, 1000), MAX_TIMEOUT_MS);
  }

  async resolveProject(projectDirectory) {
    if (typeof projectDirectory !== 'string' || !projectDirectory.trim()) throw requestError('projectDirectory is required');
    let workspace;
    let project;
    try {
      workspace = await realpath(this.workspaceRoot);
      project = await realpath(path.resolve(projectDirectory));
    } catch { throw requestError('Workspace or project directory does not exist', 404); }
    const relative = path.relative(workspace, project);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw requestError('Godot project must be inside the configured workspace', 403);
    }
    const configPath = path.join(project, 'project.godot');
    try { await access(configPath); } catch { throw requestError('project.godot was not found in the selected project', 422); }
    const config = await readFile(configPath, 'utf8');
    if (!/^\s*config_version\s*=\s*\d+/m.test(config)) throw requestError('project.godot has no valid config_version', 422);
    return { projectDirectory: project, configPath, config };
  }

  async runTool(executable, args, operation) {
    try {
      const result = await this.execute(executable, args, {
        timeout: this.timeoutMs,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
        cwd: path.dirname(executable),
      });
      return {
        operation,
        passed: true,
        exitCode: 0,
        stdout: String(result?.stdout || '').slice(0, 20000),
        stderr: String(result?.stderr || '').slice(0, 20000),
        completedAt: new Date().toISOString(),
      };
    } catch (error) {
      return {
        operation,
        passed: false,
        exitCode: Number.isInteger(error?.code) ? error.code : null,
        error: error?.killed ? 'GODOT_PROCESS_TIMEOUT' : 'GODOT_PROCESS_FAILED',
        message: String(error?.stderr || error?.message || 'Godot process failed').slice(0, 2000),
        completedAt: new Date().toISOString(),
      };
    }
  }

  async executeProject({ projectDirectory, operation, preset, outputPath } = {}) {
    const project = await this.resolveProject(projectDirectory);
    const allowedOperations = new Set(['import', 'run', 'export']);
    if (!allowedOperations.has(operation)) throw requestError('operation must be import, run, or export');

    const integration = await this.registry.get('godot');
    const executable = await this.registry.resolveExecutable('godot');
    if (!integration?.executableFound || !executable?.path) {
      return {
        operation,
        passed: false,
        blocked: true,
        error: 'GODOT_NOT_INSTALLED',
        message: 'Godot Engine runtime was not detected. Install it locally before executing this workflow.',
        projectDirectory: project.projectDirectory,
      };
    }

    let args;
    if (operation === 'import') {
      args = ['--headless', '--editor', '--path', project.projectDirectory, '--quit'];
    } else if (operation === 'run') {
      args = ['--headless', '--path', project.projectDirectory, '--quit-after', '1'];
    } else {
      if (typeof preset !== 'string' || !/^[A-Za-z0-9 _.-]{1,80}$/.test(preset.trim())) throw requestError('A valid export preset name is required');
      const presetsPath = path.join(project.projectDirectory, 'export_presets.cfg');
      let presets;
      try { presets = await readFile(presetsPath, 'utf8'); } catch { throw requestError('export_presets.cfg is required for export', 422); }
      const escaped = preset.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(`^name="${escaped}"$`, 'm').test(presets)) throw requestError('The requested export preset is not defined in export_presets.cfg', 422);
      const relativeOutput = safeProjectRelativePath(outputPath, 'outputPath');
      const absoluteOutput = path.resolve(project.projectDirectory, relativeOutput);
      const outputRelative = path.relative(project.projectDirectory, absoluteOutput);
      if (!outputRelative || outputRelative === '..' || outputRelative.startsWith('..' + path.sep) || path.isAbsolute(outputRelative)) throw requestError('Export output must remain inside the project', 403);
      const outputParentPath = await createSafeOutputParent(project.projectDirectory, outputRelative);
      const outputParent = await realpath(outputParentPath);
      const resolvedParent = path.relative(project.projectDirectory, outputParent);
      if (resolvedParent === '..' || resolvedParent.startsWith('..' + path.sep) || path.isAbsolute(resolvedParent)) {
        throw requestError('Export output resolves outside the project through a symbolic link', 403);
      }
      args = ['--headless', '--path', project.projectDirectory, '--export-release', preset.trim(), absoluteOutput];
    }

    const result = await this.runTool(executable.path, args, operation);
    return { ...result, projectDirectory: project.projectDirectory, executable: executable.path, args };
  }
}
