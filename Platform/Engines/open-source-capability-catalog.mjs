import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '../../Integrations/OpenAIGamesDesigner');
const SAFE_ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
const MAX_SKILL_BYTES = 256 * 1024;
const MAX_WORKFLOW_BYTES = 128 * 1024;
const MAX_SUPPORTING_FILES = 250;
const SKIP = new Set(['.git', '__pycache__', 'node_modules', 'vendor', 'dist', 'build']);

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function scalar(value) {
  const text = value.trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  return text;
}

function parseSkillHeader(content, fallbackId) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const fields = new Map();
  if (match) {
    for (const line of match[1].split(/\r?\n/)) {
      const field = line.match(/^([a-zA-Z][a-zA-Z0-9_-]*):\s*(.*)$/);
      if (field) fields.set(field[1], scalar(field[2]));
    }
  }
  return {
    id: fields.get('name') || fallbackId,
    description: fields.get('description') || '',
  };
}

export class OpenSourceCapabilityCatalog {
  constructor({ integrationRoot = DEFAULT_ROOT } = {}) {
    this.integrationRoot = path.resolve(integrationRoot);
  }

  async root() {
    const root = await realpath(this.integrationRoot);
    const info = await lstat(root);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Open-source integration root is not a safe directory');
    return root;
  }

  async directoryContained(root, relativePath) {
    const candidate = path.resolve(root, relativePath);
    if (!inside(root, candidate)) throw new Error('Integration directory escapes its root');
    const info = await lstat(candidate);
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Integration directory is unsafe');
    const resolved = await realpath(candidate);
    if (!inside(root, resolved)) throw new Error('Integration directory resolves outside its root');
    return resolved;
  }

  async readContained(root, relativePath, maxBytes) {
    const candidate = path.resolve(root, relativePath);
    if (!inside(root, candidate)) throw new Error('Integration path escapes its root');
    const info = await lstat(candidate);
    if (info.isSymbolicLink() || !info.isFile() || info.size > maxBytes) {
      throw new Error('Integration file is unsafe or exceeds its size limit');
    }
    const resolved = await realpath(candidate);
    if (!inside(root, resolved)) throw new Error('Integration file resolves outside its root');
    return readFile(resolved, 'utf8');
  }

  async supportingFiles(root, skillDirectory) {
    const base = await this.directoryContained(root, path.join('skills', skillDirectory));
    const result = [];
    const visit = async (directory, depth) => {
      if (depth > 8 || result.length >= MAX_SUPPORTING_FILES) return;
      const entries = await readdir(directory, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (result.length >= MAX_SUPPORTING_FILES) break;
        if (entry.isDirectory() && SKIP.has(entry.name)) continue;
        const full = path.join(directory, entry.name);
        const info = await lstat(full);
        if (info.isSymbolicLink()) continue;
        if (info.isDirectory()) await visit(full, depth + 1);
        else if (info.isFile()) result.push(path.relative(root, full).split(path.sep).join('/'));
      }
    };
    await visit(base, 0);
    return { files: result, truncated: result.length >= MAX_SUPPORTING_FILES };
  }

  async listCapabilities() {
    const root = await this.root();
    const directory = await this.directoryContained(root, 'skills');
    const entries = await readdir(directory, { withFileTypes: true });
    const items = [];
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || !SAFE_ID.test(entry.name)) continue;
      const skillPath = path.join('skills', entry.name, 'SKILL.md');
      try {
        const info = await lstat(path.join(root, skillPath));
        if (info.isSymbolicLink() || !info.isFile() || info.size > MAX_SKILL_BYTES) continue;
        const content = await this.readContained(root, skillPath, MAX_SKILL_BYTES);
        const header = parseSkillHeader(content, entry.name);
        items.push({
          id: entry.name,
          name: header.id,
          description: header.description,
          role: 'specialist-game-production',
          source: 'OpenAIGamesDesigner',
          license: 'MIT',
          instructionPath: skillPath.split(path.sep).join('/'),
          instructionBytes: Buffer.byteLength(content, 'utf8'),
          supports: ['agent-context', 'workflow-planning'],
        });
      } catch {
        // Invalid or unsafe upstream skill folders are excluded from discovery.
      }
    }
    return items;
  }

  async getCapability(id) {
    if (typeof id !== 'string' || !SAFE_ID.test(id)) return null;
    const root = await this.root();
    const items = await this.listCapabilities();
    const item = items.find(candidate => candidate.id === id);
    if (!item) return null;
    const instructions = await this.readContained(root, item.instructionPath, MAX_SKILL_BYTES);
    const supporting = await this.supportingFiles(root, id);
    return { ...item, instructions, supportingFiles: supporting.files, supportingFilesTruncated: supporting.truncated };
  }

  async listWorkflows() {
    const root = await this.root();
    const document = JSON.parse(await this.readContained(root, 'workflows/stages.json', MAX_WORKFLOW_BYTES));
    if (!document || document.schema_version !== 1 || !Array.isArray(document.stages)) {
      throw new Error('Imported workflow stage document is invalid');
    }
    const items = [];
    for (const stage of document.stages) {
      if (!stage || !Number.isInteger(stage.number) || typeof stage.workflow !== 'string' || !SAFE_ID.test(stage.workflow)) continue;
      const relativePath = 'workflows/' + stage.workflow + '.md';
      let available = false;
      try {
        const info = await lstat(path.resolve(root, relativePath));
        available = !info.isSymbolicLink() && info.isFile() && info.size <= MAX_WORKFLOW_BYTES;
      } catch { /* optional stage document */ }
      items.push({
        number: stage.number,
        name: typeof stage.name === 'string' ? stage.name : stage.workflow,
        id: stage.workflow,
        checks: Array.isArray(stage.checks) ? stage.checks : [],
        instructionPath: relativePath,
        available,
      });
    }
    return { schemaVersion: document.schema_version, items };
  }

  async getWorkflow(id) {
    if (typeof id !== 'string' || !SAFE_ID.test(id)) return null;
    const root = await this.root();
    const pathName = 'workflows/' + id + '.md';
    try {
      const instructions = await this.readContained(root, pathName, MAX_WORKFLOW_BYTES);
      return { id, source: 'OpenAIGamesDesigner', license: 'MIT', instructionPath: pathName, instructions };
    } catch {
      return null;
    }
  }

  async getIntegrationManifest() {
    const root = await this.root();
    const manifest = JSON.parse(await this.readContained(root, 'astra-integration.json', MAX_WORKFLOW_BYTES));
    if (manifest.schemaVersion !== 1 || manifest.integrationId !== 'openaigamesdesigner' ||
        manifest.sourceCommit !== 'bf30148e34f259ed8fbf8d1498cb0f8d6d7d4bd3') {
      throw new Error('Open-source integration manifest failed provenance validation');
    }
    return manifest;
  }
}
