import { lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OpenSourceIntegrationRegistry } from './open-source-integration-registry.mjs';
import { validatePngFile } from './png-integrity-validator.mjs';
import { validateExrFile } from './exr-integrity-validator.mjs';

const execFileAsync = promisify(execFile);
const MAX_TIMEOUT_MS = 20 * 60 * 1000;
const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;
const MAX_OUTPUT_FILES = 256;
const MAX_OUTPUT_DEPTH = 8;
const TARGETS = new Set(['Godot', 'Godot/Godot 4 Standard', 'Blender', 'Unity', 'Unreal']);
const IMAGE_EXTENSIONS = new Set(['.png', '.exr']);

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function safeRelative(value, field, directory = false) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || value.includes('\\') || value.includes('\0') ||
      path.posix.isAbsolute(value) || /^[a-zA-Z]:/.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      (!directory && path.extname(value).toLowerCase() !== '.ptex')) {
    throw requestError(directory
      ? field + ' must be a safe project-relative output directory'
      : field + ' must be a safe project-relative .ptex path');
  }
  return value;
}

function assertInside(root, candidate, field) {
  const relative = path.relative(root, candidate);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw requestError(field + ' is outside its allowed root', 403);
  }
  return relative;
}

async function resolveProject(workspaceRoot, projectDirectory) {
  let workspace;
  let project;
  try {
    workspace = await realpath(workspaceRoot);
    project = await realpath(projectDirectory);
  } catch {
    throw requestError('Workspace or project directory does not exist', 404);
  }
  assertInside(workspace, project, 'Material Maker project');
  return project;
}

async function resolveInput(project, relativePath) {
  const absolute = path.resolve(project, relativePath);
  assertInside(project, absolute, 'Material Maker input');
  const info = await lstat(absolute);
  if (info.isSymbolicLink() || !info.isFile()) {
    throw requestError('Material Maker input must be a regular non-symbolic-link file');
  }
  const resolved = await realpath(absolute);
  assertInside(project, resolved, 'Material Maker input target');
  return resolved;
}

async function prepareOutputParent(project, relativePath) {
  const parts = relativePath.split('/');
  const directoryName = parts.pop();
  let current = project;
  for (const segment of parts) {
    const next = path.join(current, segment);
    let info;
    try {
      info = await lstat(next);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      try { await mkdir(next); }
      catch (mkdirError) { if (mkdirError?.code !== 'EEXIST') throw mkdirError; }
      info = await lstat(next);
    }
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw requestError('Material Maker output path contains a symbolic link or non-directory component', 403);
    }
    const resolved = await realpath(next);
    assertInside(project, resolved, 'Material Maker output parent');
    current = resolved;
  }
  const finalPath = path.join(current, directoryName);
  assertInside(project, finalPath, 'Material Maker output directory');
  try {
    await lstat(finalPath);
    throw requestError('Material Maker output directory already exists; refusing to overwrite user data', 409);
  } catch (error) {
    if (error?.status) throw error;
    if (error?.code !== 'ENOENT') throw error;
  }
  return { parent: current, finalPath, directoryName };
}

async function inspectOutputTree(root, target) {
  const files = [];
  let totalBytes = 0;
  let entryCount = 0;
  async function walk(directory, depth) {
    if (depth > MAX_OUTPUT_DEPTH) throw requestError('Material Maker output exceeds the directory depth limit');
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      entryCount += 1;
      if (entryCount > MAX_OUTPUT_FILES) throw requestError('Material Maker output exceeds the filesystem-entry limit');
      const absolute = path.join(directory, entry.name);
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) throw requestError('Material Maker output contains a symbolic link', 403);
      if (info.isDirectory()) {
        await walk(absolute, depth + 1);
        continue;
      }
      if (!info.isFile()) throw requestError('Material Maker output contains an unsupported filesystem entry');
      if (info.size <= 0) throw requestError('Material Maker generated an empty output file');
      totalBytes += info.size;
      if (totalBytes > MAX_OUTPUT_BYTES) throw requestError('Material Maker output exceeds the 512 MiB limit');
      const extension = path.extname(entry.name).toLowerCase();
      files.push({ absolute, relativePath: path.relative(root, absolute).split(path.sep).join('/'), extension, sizeBytes: info.size });
    }
  }
  await walk(root, 0);
  if (!files.length) throw requestError('Material Maker completed without producing any files');
  const images = files.filter(file => IMAGE_EXTENSIONS.has(file.extension));
  if (!images.length) throw requestError('Material Maker did not produce any PNG or EXR texture maps');
  for (const image of images) {
    const beforeOpen = await lstat(image.absolute);
    if (beforeOpen.isSymbolicLink() || !beforeOpen.isFile()) throw requestError('Material Maker texture output must be a regular file', 403);
    const handle = await open(image.absolute, 'r');
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.dev !== beforeOpen.dev || info.ino !== beforeOpen.ino) {
        throw requestError('Material Maker texture output changed while being opened', 409);
      }
      if (image.extension === '.png') {
        try { image.validation = await validatePngFile(image.absolute, info.size); }
        catch (error) { throw requestError('Material Maker produced an invalid PNG texture: ' + String(error?.message || 'integrity check failed')); }
      } else {
        try { image.validation = await validateExrFile(image.absolute, info.size); }
        catch (error) { throw requestError('Material Maker produced an invalid EXR texture: ' + String(error?.message || 'integrity check failed')); }
      }
    } finally {
      await handle.close();
    }
  }
  const required = target.startsWith('Godot/') || target === 'Godot' ? '.tres'
    : target === 'Unity' ? '.mat'
      : target === 'Unreal' ? '.py' : null;
  if (required && !files.some(file => file.extension === required)) {
    throw requestError('Material Maker output is missing the expected ' + required + ' target artifact');
  }
  return { files: files.map(({ relativePath, extension, sizeBytes, validation }) => ({ relativePath, extension, sizeBytes, ...(validation ? { validation } : {}) })), fileCount: files.length, totalBytes, imageCount: images.length };
}

export class MaterialMakerEngineAdapter {
  constructor({ workspaceRoot, registry = new OpenSourceIntegrationRegistry(), execute = execFileAsync, timeoutMs = 300000 } = {}) {
    if (!workspaceRoot) throw new TypeError('workspaceRoot is required');
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.registry = registry;
    this.execute = execute;
    this.timeoutMs = Math.min(Math.max(Number(timeoutMs) || 300000, 1000), MAX_TIMEOUT_MS);
  }

  async exportMaterial({ projectDirectory, inputPath, outputDirectory, target = 'Godot' } = {}) {
    const project = await resolveProject(this.workspaceRoot, projectDirectory);
    const source = safeRelative(inputPath, 'inputPath');
    const destination = safeRelative(outputDirectory, 'outputDirectory', true);
    if (typeof target !== 'string' || !TARGETS.has(target)) {
      throw requestError('target must be one of the supported Material Maker export targets: ' + [...TARGETS].join(', '));
    }
    const input = await resolveInput(project, source);
    const integration = await this.registry.get('material-maker');
    const executable = await this.registry.resolveExecutable('material-maker');
    if (!integration?.executableFound || !executable?.path) {
      return { operation: 'export-material', passed: false, blocked: true, error: 'MATERIAL_MAKER_NOT_INSTALLED',
        message: 'Material Maker runtime was not detected. Install it locally before exporting.',
        projectDirectory: project, inputPath: source, outputDirectory: destination, target };
    }

    const output = await prepareOutputParent(project, destination);
    const stagePath = path.join(output.parent, '.' + output.directoryName + '.' + randomUUID() + '.stage');
    await mkdir(stagePath);
    try {
      const args = ['--export-material', '--target', target, '-o', stagePath, input];
      let processResult;
      try {
        processResult = await this.execute(executable.path, args, {
          cwd: project, timeout: this.timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
        });
      } catch (error) {
        return { operation: 'export-material', passed: false, blocked: false,
          error: error?.killed ? 'MATERIAL_MAKER_PROCESS_TIMEOUT' : 'MATERIAL_MAKER_EXPORT_FAILED',
          message: String(error?.stderr || error?.message || 'Material Maker export failed').slice(0, 2000),
          projectDirectory: project, inputPath: source, outputDirectory: destination, target };
      }
      const outputInfo = await lstat(stagePath);
      const outputRealPath = await realpath(stagePath);
      assertInside(output.parent, outputRealPath, 'Material Maker staging directory');
      if (outputInfo.isSymbolicLink() || !outputInfo.isDirectory() || outputRealPath !== stagePath) {
        throw requestError('Material Maker staging output is not a regular project-local directory', 403);
      }
      const inspection = await inspectOutputTree(stagePath, target);
      try {
        await rename(stagePath, output.finalPath);
      } catch (error) {
        if (['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error?.code)) {
          return { operation: 'export-material', passed: false, error: 'MATERIAL_MAKER_OUTPUT_CONFLICT',
            message: 'Material Maker output destination was created concurrently; existing user data was preserved.',
            projectDirectory: project, inputPath: source, outputDirectory: destination, target };
        }
        throw error;
      }
      return { operation: 'export-material', passed: true, qualityGate: 'PASSED',
        projectDirectory: project, inputPath: source, outputDirectory: destination, target,
        executable: executable.path, version: integration.version || null, ...inspection,
        stdout: String(processResult?.stdout || '').slice(0, 12000),
        stderr: String(processResult?.stderr || '').slice(0, 12000), completedAt: new Date().toISOString() };
    } finally {
      await rm(stagePath, { recursive: true, force: true });
    }
  }
}
