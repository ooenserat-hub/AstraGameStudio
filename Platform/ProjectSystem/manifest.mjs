import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile } from 'node:fs/promises';
import path from 'node:path';

export const MANIFEST_FILE = 'astra.project.json';
const SUPPORTED_TARGETS = new Set(['Windows', 'Android']);

export function createProjectManifest({ name, engineVersion = null, targets = ['Windows', 'Android'] }) {
  const manifest = {
    schemaVersion: 1,
    id: randomUUID(),
    name: typeof name === 'string' ? name.trim() : name,
    createdAt: new Date().toISOString(),
    engine: { id: 'unreal-engine', version: engineVersion },
    targets: [...targets],
  };
  const errors = validateProjectManifest(manifest);
  if (errors.length) throw new TypeError(errors.join('; '));
  return manifest;
}

export function validateProjectManifest(value) {
  const errors = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ['Manifest must be an object'];
  if (value.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (typeof value.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.id)) errors.push('id must be a UUID');
  if (typeof value.name !== 'string' || value.name.trim().length === 0) errors.push('name is required');
  if (!value.engine || value.engine.id !== 'unreal-engine') errors.push('engine.id must be unreal-engine');
  if (value.engine && value.engine.version !== null && typeof value.engine.version !== 'string') errors.push('engine.version must be a string or null');
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) errors.push('createdAt must be an ISO date');
  if (!Array.isArray(value.targets) || value.targets.length === 0) errors.push('targets must be a non-empty array');
  else {
    for (const target of value.targets) if (!SUPPORTED_TARGETS.has(target)) errors.push(`unsupported target: ${target}`);
    if (new Set(value.targets).size !== value.targets.length) errors.push('targets must not contain duplicates');
  }
  return errors;
}

export async function saveProjectManifest(projectDirectory, manifest) {
  const errors = validateProjectManifest(manifest);
  if (errors.length) throw new TypeError(errors.join('; '));
  const directory = path.resolve(projectDirectory);
  await mkdir(directory, { recursive: true });
  const filePath = path.join(directory, MANIFEST_FILE);
  const handle = await open(filePath, 'wx');
  try {
    await handle.writeFile(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  } finally {
    await handle.close();
  }
  return filePath;
}

export async function loadProjectManifest(projectDirectory) {
  const filePath = path.join(path.resolve(projectDirectory), MANIFEST_FILE);
  const manifest = JSON.parse(await readFile(filePath, 'utf8'));
  const errors = validateProjectManifest(manifest);
  if (errors.length) throw new TypeError(errors.join('; '));
  return manifest;
}
