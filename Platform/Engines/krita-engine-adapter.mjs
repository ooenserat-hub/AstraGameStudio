import { link, lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OpenSourceIntegrationRegistry } from './open-source-integration-registry.mjs';
import { validatePngFile } from './png-integrity-validator.mjs';

const execFileAsync = promisify(execFile);
const MAX_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_IMAGE_BYTES = 128 * 1024 * 1024;
const EXPORT_FORMATS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff']);

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function safeRelative(value, field, extensions) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || value.includes('\\') || value.includes('\0') ||
      path.posix.isAbsolute(value) || /^[a-zA-Z]:/.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      !extensions.has(path.extname(value).toLowerCase())) {
    throw requestError(`${field} must be a safe project-relative path with a supported extension`);
  }
  return value;
}

function assertInside(root, candidate, field) {
  const relative = path.relative(root, candidate);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw requestError(`${field} is outside its allowed root`, 403);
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
  assertInside(workspace, project, 'Krita project');
  return project;
}

async function resolveInput(project, relativePath) {
  const absolute = path.resolve(project, relativePath);
  assertInside(project, absolute, 'Krita input');
  const info = await lstat(absolute);
  if (info.isSymbolicLink() || !info.isFile()) {
    throw requestError('Krita input must be a regular non-symbolic-link file');
  }
  const resolved = await realpath(absolute);
  assertInside(project, resolved, 'Krita input target');
  return resolved;
}

async function prepareOutputParent(project, relativePath) {
  const parts = relativePath.split('/');
  const fileName = parts.pop();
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
      throw requestError('Krita output path contains a symbolic link or non-directory component', 403);
    }
    const resolved = await realpath(next);
    assertInside(project, resolved, 'Krita output directory');
    current = resolved;
  }
  const finalPath = path.join(current, fileName);
  assertInside(project, finalPath, 'Krita output');
  try {
    await lstat(finalPath);
    throw requestError('Krita output already exists; refusing to overwrite user data', 409);
  } catch (error) {
    if (error?.status) throw error;
    if (error?.code !== 'ENOENT') throw error;
  }
  return { finalPath, parent: current, fileName };
}

function validateRasterHeader(buffer, extension) {
  if (extension === '.png') return buffer.length >= 24 &&
    buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
    buffer.toString('ascii', 12, 16) === 'IHDR' &&
    buffer.readUInt32BE(16) > 0 && buffer.readUInt32BE(20) > 0;
  if (extension === '.jpg' || extension === '.jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (extension === '.webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP' && buffer.readUInt32LE(4) + 8 >= 12;
  if (extension === '.tif' || extension === '.tiff') return buffer.length >= 8 &&
    (buffer.toString('ascii', 0, 4) === 'II*\0' || buffer.toString('ascii', 0, 4) === 'MM\0*');
  return false;
}

async function readStagedImageHeader(filePath) {
  const beforeOpen = await lstat(filePath);
  if (beforeOpen.isSymbolicLink() || !beforeOpen.isFile()) throw requestError('Krita output must be a regular non-symbolic-link file');
  const handle = await open(filePath, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.dev !== beforeOpen.dev || info.ino !== beforeOpen.ino) throw requestError('Krita staged output changed while being opened');
    const header = Buffer.alloc(32);
    await handle.read(header, 0, header.length, 0);
    return { info, header };
  } finally {
    await handle.close();
  }
}

export class KritaEngineAdapter {
  constructor({ workspaceRoot, registry = new OpenSourceIntegrationRegistry(), execute = execFileAsync, timeoutMs = 120000 } = {}) {
    if (!workspaceRoot) throw new TypeError('workspaceRoot is required');
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.registry = registry;
    this.execute = execute;
    this.timeoutMs = Math.min(Math.max(Number(timeoutMs) || 120000, 1000), MAX_TIMEOUT_MS);
  }

  async exportImage({ projectDirectory, inputPath, outputPath } = {}) {
    const project = await resolveProject(this.workspaceRoot, projectDirectory);
    const source = safeRelative(inputPath, 'inputPath', new Set(['.kra']));
    const destination = safeRelative(outputPath, 'outputPath', EXPORT_FORMATS);
    const input = await resolveInput(project, source);

    const integration = await this.registry.get('krita');
    const executable = await this.registry.resolveExecutable('krita');
    if (!integration?.executableFound || !executable?.path) {
      return { operation: 'export-image', passed: false, blocked: true, error: 'KRITA_NOT_INSTALLED',
        message: 'Krita runtime was not detected. Install it locally before exporting artwork.',
        projectDirectory: project, inputPath: source, outputPath: destination };
    }

    const target = await prepareOutputParent(project, destination);
    const extension = path.extname(target.fileName).toLowerCase();
    const stageName = `.${path.basename(target.fileName, extension)}.${randomUUID()}${extension}`;
    const stagePath = path.join(target.parent, stageName);
    const args = [input, '--export', '--export-filename', stagePath];
    try {
      let processResult;
      try {
        processResult = await this.execute(executable.path, args, {
          cwd: project, timeout: this.timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
        });
      } catch (error) {
        return { operation: 'export-image', passed: false,
          error: error?.killed ? 'KRITA_PROCESS_TIMEOUT' : 'KRITA_EXPORT_FAILED',
          message: String(error?.stderr || error?.message || 'Krita export failed').slice(0, 2000),
          projectDirectory: project, inputPath: source, outputPath: destination };
      }

      let outputInfo;
      let header;
      try {
        const result = await readStagedImageHeader(stagePath);
        outputInfo = result.info;
        header = result.header;
      } catch (error) {
        if (error?.code === 'ENOENT') {
          return { operation: 'export-image', passed: false, error: 'KRITA_OUTPUT_MISSING',
            message: 'Krita exited without creating the staged raster image.',
            projectDirectory: project, inputPath: source, outputPath: destination };
        }
        throw error;
      }
      if (outputInfo.size < 8 || outputInfo.size > MAX_IMAGE_BYTES) {
        return { operation: 'export-image', passed: false, error: 'KRITA_OUTPUT_INVALID',
          message: 'Krita output is outside the allowed file-size bounds.',
          projectDirectory: project, inputPath: source, outputPath: destination };
      }
      if (!validateRasterHeader(header, extension)) {
        return { operation: 'export-image', passed: false, error: 'KRITA_OUTPUT_FORMAT_MISMATCH',
          message: 'Exported image header does not match the requested file extension.',
          projectDirectory: project, inputPath: source, outputPath: destination };
      }
      let rasterValidation = null;
      if (extension === '.png') {
        try { rasterValidation = await validatePngFile(stagePath, outputInfo.size); }
        catch (error) {
          return { operation: 'export-image', passed: false, error: 'KRITA_OUTPUT_FORMAT_MISMATCH',
            message: String(error?.message || 'PNG integrity validation failed').slice(0, 500),
            projectDirectory: project, inputPath: source, outputPath: destination };
        }
      }

      try {
        await link(stagePath, target.finalPath);
      } catch (error) {
        if (error?.code === 'EEXIST') {
          return { operation: 'export-image', passed: false, error: 'KRITA_OUTPUT_CONFLICT',
            message: 'Another process created the destination; the existing file was preserved.',
            projectDirectory: project, inputPath: source, outputPath: destination };
        }
        throw error;
      }
      return {
        operation: 'export-image', passed: true, qualityGate: 'PASSED',
        projectDirectory: project, inputPath: source, outputPath: destination,
        outputSizeBytes: outputInfo.size, format: extension.slice(1), rasterValidation,
        executable: executable.path, version: integration.version || null,
        stdout: String(processResult?.stdout || '').slice(0, 10000),
        stderr: String(processResult?.stderr || '').slice(0, 10000),
        completedAt: new Date().toISOString(),
      };
    } finally {
      await unlink(stagePath).catch(error => { if (error?.code !== 'ENOENT') throw error; });
    }
  }
}
