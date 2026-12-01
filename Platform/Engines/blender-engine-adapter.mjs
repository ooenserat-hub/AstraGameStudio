import { access, link, lstat, mkdir, mkdtemp, realpath, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OpenSourceIntegrationRegistry } from './open-source-integration-registry.mjs';
import { ModelAssetInspector } from './model-asset-inspector.mjs';

const execFileAsync = promisify(execFile);
const MAX_TIMEOUT_MS = 20 * 60 * 1000;
const MAX_GLB_BYTES = 256 * 1024 * 1024;

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function safeRelative(value, field, extension) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || value.includes('\\') || value.includes('\0') ||
      path.posix.isAbsolute(value) || /^[a-zA-Z]:/.test(value) ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      path.extname(value).toLowerCase() !== extension) {
    throw requestError(`${field} must be a safe project-relative ${extension} path`);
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
  assertInside(workspace, project, 'Blender project');
  return project;
}

async function resolveInput(project, relativePath) {
  const absolute = path.resolve(project, relativePath);
  assertInside(project, absolute, 'Blender input');
  const info = await lstat(absolute);
  if (info.isSymbolicLink() || !info.isFile()) {
    throw requestError('Blender input must be a regular non-symbolic-link file');
  }
  const resolved = await realpath(absolute);
  assertInside(project, resolved, 'Blender input target');
  return resolved;
}

// Walk output directories one component at a time. Never create a child through
// an existing symlink/junction before checking where that component resolves.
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
      try {
        await mkdir(next);
      } catch (mkdirError) {
        if (mkdirError?.code !== 'EEXIST') throw mkdirError;
      }
      info = await lstat(next);
    }
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw requestError('Blender output path contains a symbolic link or non-directory component', 403);
    }
    const resolved = await realpath(next);
    assertInside(project, resolved, 'Blender output directory');
    current = resolved;
  }
  const finalPath = path.join(current, fileName);
  assertInside(project, finalPath, 'Blender output');
  try {
    await lstat(finalPath);
    throw requestError('Blender output already exists; refusing to overwrite user data', 409);
  } catch (error) {
    if (error?.status) throw error;
    if (error?.code !== 'ENOENT') throw error;
  }
  return { finalPath, parent: current, fileName };
}

const BLENDER_EXPORT_SCRIPT = `import bpy
import sys

args = sys.argv[sys.argv.index("--") + 1:]
if len(args) != 2:
    raise RuntimeError("Expected exactly input and output paths")
input_path, output_path = args
bpy.ops.wm.open_mainfile(filepath=input_path)
result = bpy.ops.export_scene.gltf(filepath=output_path, export_format='GLB', check_existing=False)
if 'FINISHED' not in result:
    raise RuntimeError("glTF binary export operator did not finish")
`;

export class BlenderEngineAdapter {
  constructor({ workspaceRoot, registry = new OpenSourceIntegrationRegistry(), inspector = new ModelAssetInspector(), execute = execFileAsync, timeoutMs = 300000 } = {}) {
    if (!workspaceRoot) throw new TypeError('workspaceRoot is required');
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.registry = registry;
    this.inspector = inspector;
    this.execute = execute;
    this.timeoutMs = Math.min(Math.max(Number(timeoutMs) || 300000, 1000), MAX_TIMEOUT_MS);
  }

  async exportGlb({ projectDirectory, inputPath, outputPath } = {}) {
    const project = await resolveProject(this.workspaceRoot, projectDirectory);
    const source = safeRelative(inputPath, 'inputPath', '.blend');
    const destination = safeRelative(outputPath, 'outputPath', '.glb');
    const input = await resolveInput(project, source);

    const integration = await this.registry.get('blender');
    const executable = await this.registry.resolveExecutable('blender');
    if (!integration?.executableFound || !executable?.path) {
      return { operation: 'export-glb', passed: false, blocked: true, error: 'BLENDER_NOT_INSTALLED',
        message: 'Blender runtime was not detected. Install it locally before exporting.',
        projectDirectory: project, inputPath: source, outputPath: destination };
    }

    const target = await prepareOutputParent(project, destination);
    const stageName = `.${path.basename(target.fileName, '.glb')}.${randomUUID()}.glb`;
    const stagePath = path.join(target.parent, stageName);
    const stageRelative = path.relative(project, stagePath).split(path.sep).join('/');
    const tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'astra-blender-'));
    const scriptPath = path.join(tempDirectory, 'export_glb.py');
    try {
      await writeFile(scriptPath, BLENDER_EXPORT_SCRIPT, { encoding: 'utf8', flag: 'wx' });
      const args = ['--background', '--disable-autoexec', '--python-exit-code', '17',
        '--python', scriptPath, '--', input, stagePath];
      let processResult;
      try {
        processResult = await this.execute(executable.path, args, {
          cwd: project, timeout: this.timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
        });
      } catch (error) {
        return { operation: 'export-glb', passed: false, blocked: false,
          error: error?.killed ? 'BLENDER_PROCESS_TIMEOUT' : 'BLENDER_EXPORT_FAILED',
          message: String(error?.stderr || error?.message || 'Blender export failed').slice(0, 2000),
          projectDirectory: project, inputPath: source, outputPath: destination };
      }

      let outputInfo;
      try { outputInfo = await lstat(stagePath); }
      catch {
        return { operation: 'export-glb', passed: false, error: 'BLENDER_OUTPUT_MISSING',
          message: 'Blender exited without creating the staged GLB file.',
          projectDirectory: project, inputPath: source, outputPath: destination,
          stdout: String(processResult?.stdout || '').slice(0, 12000),
          stderr: String(processResult?.stderr || '').slice(0, 12000) };
      }
      const stagedRealPath = await realpath(stagePath);
      assertInside(project, stagedRealPath, 'Blender staged output');
      if (stagedRealPath !== stagePath || outputInfo.isSymbolicLink() || !outputInfo.isFile() || outputInfo.size < 20 || outputInfo.size > MAX_GLB_BYTES) {
        return { operation: 'export-glb', passed: false, error: 'BLENDER_OUTPUT_INVALID',
          message: 'Blender output is not a bounded regular GLB file.',
          projectDirectory: project, inputPath: source, outputPath: destination };
      }

      const validation = await this.inspector.validateGltf(project, stageRelative);
      if (!validation?.passed) {
        return { operation: 'export-glb', passed: false, qualityGate: 'FAILED',
          error: 'GLTF_VALIDATION_FAILED', projectDirectory: project, inputPath: source,
          outputPath: destination, validation };
      }

      try {
        await link(stagePath, target.finalPath); // atomic no-overwrite publication on the same volume
      } catch (error) {
        if (error?.code === 'EEXIST') {
          return { operation: 'export-glb', passed: false, error: 'BLENDER_OUTPUT_CONFLICT',
            message: 'Another process created the destination; the existing file was preserved.',
            projectDirectory: project, inputPath: source, outputPath: destination };
        }
        throw error;
      }
      return {
        operation: 'export-glb', passed: true, qualityGate: 'PASSED',
        projectDirectory: project, inputPath: source, outputPath: destination,
        outputSizeBytes: outputInfo.size, executable: executable.path,
        version: integration.version || null, validation,
        stdout: String(processResult?.stdout || '').slice(0, 12000),
        stderr: String(processResult?.stderr || '').slice(0, 12000),
        completedAt: new Date().toISOString(),
      };
    } finally {
      await unlink(stagePath).catch(error => { if (error?.code !== 'ENOENT') throw error; });
      await rm(tempDirectory, { recursive: true, force: true });
    }
  }
}
