import { mkdir, readdir, rmdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  MANIFEST_FILE,
  createProjectManifest,
  loadProjectManifest,
  saveProjectManifest,
} from './manifest.mjs';

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const SAFE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,63}$/;

export function validateProjectDirectoryName(name) {
  if (typeof name !== 'string' || name.length === 0) return 'Project directory name is required';
  if (name !== name.trim()) return 'Project directory name cannot start or end with whitespace';
  if (!SAFE_NAME.test(name)) return 'Use 1-64 letters, numbers, spaces, dots, underscores, or hyphens; start with a letter or number';
  if (name.endsWith('.') || name.endsWith(' ')) return 'Project directory name cannot end with a dot or space';
  if (WINDOWS_RESERVED_NAMES.test(name.split('.')[0])) return 'Project directory name is reserved by Windows';
  if (name === '.' || name === '..') return 'Relative path segments are not allowed';
  return null;
}

export function resolveProjectDirectory(workspaceRoot, projectName) {
  const error = validateProjectDirectoryName(projectName);
  if (error) throw new TypeError(error);
  const root = path.resolve(workspaceRoot);
  const destination = path.resolve(root, projectName);
  if (path.dirname(destination) !== root) throw new TypeError('Project path escapes the workspace root');
  return destination;
}

// Compensating cleanup is deliberately identity-bound and refuses to delete
// unexpected files. It is safe to call after a partially completed creation.
export async function removeCreatedProjectWorkspace(directory, manifestId) {
  const target = path.resolve(directory);
  const manifest = await loadProjectManifest(target);
  if (!manifestId || manifest.id !== manifestId) throw new Error('Workspace identity mismatch; cleanup refused');
  const expected = new Set([MANIFEST_FILE, `${manifest.name}.uproject`]);
  const entries = await readdir(target, { withFileTypes: true });
  if (entries.some(entry => !entry.isFile() || !expected.has(entry.name))) {
    throw new Error('Workspace contains unexpected content; cleanup refused');
  }
  await rm(path.join(target, MANIFEST_FILE), { force: false });
  await rm(path.join(target, `${manifest.name}.uproject`), { force: true });
  await rmdir(target);
  return true;
}

export async function createProjectWorkspace(workspaceRoot, options) {
  if (!options || typeof options !== 'object') throw new TypeError('Project options are required');
  const { name, engineVersion = null, targets = ['Windows', 'Android'] } = options;
  const destination = resolveProjectDirectory(workspaceRoot, name);
  const manifest = createProjectManifest({ name, engineVersion, targets });

  await mkdir(path.resolve(workspaceRoot), { recursive: true });
  await mkdir(destination);
  try {
    await saveProjectManifest(destination, manifest);
    const projectFile = path.join(destination, `${name}.uproject`);
    const unrealProject = { FileVersion: 3, Category: '', Description: '', Modules: [], Plugins: [] };
    if (manifest.engine.version) unrealProject.EngineAssociation = manifest.engine.version;
    await writeFile(projectFile, JSON.stringify(unrealProject, null, 2) + String.fromCharCode(10), { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    try {
      const entries = await readdir(destination);
      if (entries.every(entry => [MANIFEST_FILE, `${name}.uproject`].includes(entry))) {
        if (entries.includes(MANIFEST_FILE)) await rm(path.join(destination, MANIFEST_FILE), { force: true });
        if (entries.includes(`${name}.uproject`)) await rm(path.join(destination, `${name}.uproject`), { force: true });
        await rmdir(destination);
      }
    } catch { /* Preserve the original error; diagnostics handle incomplete cleanup. */ }
    throw error;
  }
  return { directory: destination, manifest };
}

export async function listProjectWorkspaces(workspaceRoot) {
  const root = path.resolve(workspaceRoot);
  await mkdir(root, { recursive: true });
  const entries = await readdir(root, { withFileTypes: true });
  const projects = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(root, entry.name);
    try {
      const manifest = await loadProjectManifest(directory);
      projects.push({ directory, manifest });
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      projects.push({ directory, invalid: true, error: error.message });
    }
  }
  return projects.sort((a, b) => path.basename(a.directory).localeCompare(path.basename(b.directory)));
}
