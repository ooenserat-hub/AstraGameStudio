import { readdir, lstat, realpath, readFile } from 'node:fs/promises';
import path from 'node:path';

const CATEGORIES = new Map([
  ['.js', 'code'], ['.mjs', 'code'], ['.cjs', 'code'], ['.ts', 'code'], ['.tsx', 'code'],
  ['.jsx', 'code'], ['.py', 'code'], ['.cs', 'code'], ['.cpp', 'code'], ['.h', 'code'],
  ['.hpp', 'code'], ['.java', 'code'], ['.kt', 'code'], ['.rs', 'code'], ['.go', 'code'],
  ['.md', 'documentation'], ['.txt', 'documentation'], ['.rst', 'documentation'],
  ['.json', 'configuration'], ['.yaml', 'configuration'], ['.yml', 'configuration'],
  ['.toml', 'configuration'], ['.ini', 'configuration'], ['.xml', 'configuration'],
  ['.uproject', 'engine-project'], ['.uplugin', 'engine-plugin'], ['.gd', 'code'],
  ['.tscn', 'scene'], ['.tres', 'resource'], ['.blend', '3d-model'], ['.fbx', '3d-model'],
  ['.obj', '3d-model'], ['.gltf', '3d-model'], ['.glb', '3d-model'], ['.stl', '3d-model'],
  ['.png', 'image'], ['.jpg', 'image'], ['.jpeg', 'image'], ['.webp', 'image'],
  ['.wav', 'audio'], ['.mp3', 'audio'], ['.ogg', 'audio'], ['.flac', 'audio'],
  ['.mp4', 'video'], ['.mov', 'video'], ['.webm', 'video'],
]);

const SKIP_DIRECTORIES = new Set([
  '.git', '.svn', 'node_modules', '.gradle', '.idea', '.vs', 'Binaries',
  'DerivedDataCache', 'Intermediate', 'Saved', 'Cache', 'Caches', 'build', 'dist',
]);
const TEXT_CATEGORIES = new Set(['code', 'documentation', 'configuration', 'engine-project', 'engine-plugin', 'scene', 'resource']);
const MAX_FILES = 3000;
const MAX_DEPTH = 18;
const MAX_TEXT_BYTES = 512 * 1024;

function insideRoot(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

export class ProjectDiscoveryEngine {
  async scan(projectDirectory, { query = '', maxFiles = MAX_FILES } = {}) {
    const root = await realpath(projectDirectory);
    const normalizedQuery = String(query).trim().slice(0, 120).toLocaleLowerCase();
    const safeLimit = Math.min(MAX_FILES, Math.max(1, Number.isInteger(maxFiles) ? maxFiles : MAX_FILES));
    const files = [];
    const counts = {};
    const matches = [];
    let skipped = 0;
    let truncated = false;

    const visit = async (directory, depth) => {
      if (depth > MAX_DEPTH || files.length >= safeLimit) { truncated = true; return; }
      const entries = await readdir(directory, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (files.length >= safeLimit) { truncated = true; break; }
        if (entry.name.startsWith('.') && entry.isDirectory()) { skipped++; continue; }
        const fullPath = path.join(directory, entry.name);
        const info = await lstat(fullPath);
        if (info.isSymbolicLink()) { skipped++; continue; }
        if (info.isDirectory()) {
          if (SKIP_DIRECTORIES.has(entry.name)) { skipped++; continue; }
          await visit(fullPath, depth + 1);
          continue;
        }
        if (!info.isFile()) { skipped++; continue; }
        const extension = path.extname(entry.name).toLowerCase();
        const category = CATEGORIES.get(extension);
        if (!category) { skipped++; continue; }
        const relativePath = path.relative(root, fullPath).split(path.sep).join('/');
        if (!insideRoot(root, fullPath)) { skipped++; continue; }
        const record = { path: relativePath, name: entry.name, extension, category, size: info.size };
        files.push(record);
        counts[category] = (counts[category] || 0) + 1;

        if (normalizedQuery && TEXT_CATEGORIES.has(category) && info.size <= MAX_TEXT_BYTES) {
          try {
            const source = await readFile(fullPath, 'utf8');
            const index = source.toLocaleLowerCase().indexOf(normalizedQuery);
            if (index >= 0) {
              const start = Math.max(0, index - 90);
              const snippet = source.slice(start, Math.min(source.length, index + normalizedQuery.length + 130))
                .replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
              matches.push({ ...record, snippet });
            }
          } catch {
            skipped++;
          }
        }
      }
    };

    await visit(root, 0);
    files.sort((a, b) => a.path.localeCompare(b.path));
    matches.sort((a, b) => a.path.localeCompare(b.path));
    return {
      scannedFiles: files.length,
      skippedEntries: skipped,
      truncated,
      query: normalizedQuery,
      counts,
      matches,
      files,
      limits: { maxFiles: safeLimit, maxDepth: MAX_DEPTH, maxTextBytes: MAX_TEXT_BYTES },
    };
  }
}
