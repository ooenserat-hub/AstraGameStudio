import { createHash } from 'node:crypto';
import { open, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

const MAX_HASHED_ASSET_BYTES = 1024 * 1024 * 1024;
const HASH_CHUNK_BYTES = 1024 * 1024;

const MIME_TYPES = new Map([
  ['.png','image/png'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.webp','image/webp'],
  ['.wav','audio/wav'],['.mp3','audio/mpeg'],['.ogg','audio/ogg'],['.flac','audio/flac'],
  ['.mp4','video/mp4'],['.mov','video/quicktime'],['.webm','video/webm'],
  ['.glb','model/gltf-binary'],['.gltf','model/gltf+json'],['.obj','model/obj'],['.fbx','application/octet-stream'],
  ['.blend','application/x-blender'],['.stl','model/stl'],['.uproject','application/json'],['.uplugin','application/json'],
  ['.json','application/json'],['.xml','application/xml'],['.yaml','text/yaml'],['.yml','text/yaml'],
  ['.md','text/markdown'],['.txt','text/plain'],['.js','text/javascript'],['.mjs','text/javascript'],
  ['.ts','text/typescript'],['.py','text/x-python'],['.cs','text/x-csharp'],['.kt','text/x-kotlin'],
]);

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function sameFileIdentity(left, right) {
  return left.isFile() && right.isFile() &&
    left.dev === right.dev && left.ino === right.ino &&
    left.size === right.size && left.mtimeNs === right.mtimeNs &&
    left.ctimeNs === right.ctimeNs;
}

function validateDiscoveredPath(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 ||
      value.includes('\0') || path.isAbsolute(value) ||
      /^[a-zA-Z]:/.test(value) ||
      value.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) {
    throw new Error('A safe project-relative asset path is required');
  }
}

export class AssetMetadataExtractor {
  async extract(projectDirectory, discoveredFile) {
    validateDiscoveredPath(discoveredFile?.path);
    if (!discoveredFile || typeof discoveredFile.extension !== 'string' ||
        typeof discoveredFile.category !== 'string' || !discoveredFile.category.trim()) {
      throw new Error('Discovered asset metadata is incomplete');
    }

    const root = await realpath(projectDirectory);
    const segments = discoveredFile.path.split(/[\\/]/);
    let candidate = root;
    let beforeOpen;
    for (let index = 0; index < segments.length; index += 1) {
      candidate = path.join(candidate, segments[index]);
      const componentInfo = await lstat(candidate, { bigint: true });
      if (componentInfo.isSymbolicLink()) {
        throw new Error('Asset path contains a symbolic link or junction');
      }
      const finalSegment = index === segments.length - 1;
      if (finalSegment) beforeOpen = componentInfo;
      else if (!componentInfo.isDirectory()) {
        throw new Error('Asset path contains a non-directory parent component');
      }
    }
    if (!isInside(root, candidate)) throw new Error('Asset path escapes project directory');
    if (!beforeOpen.isFile()) throw new Error('Asset must be a regular non-symbolic-link file');
    if (beforeOpen.size > BigInt(MAX_HASHED_ASSET_BYTES)) {
      throw new Error('Asset exceeds the 1 GiB metadata hashing limit');
    }

    const resolved = await realpath(candidate);
    if (!isInside(root, resolved)) throw new Error('Asset resolves outside project directory');

    const extension = path.extname(candidate).toLowerCase();
    if (extension !== discoveredFile.extension.toLowerCase()) {
      throw new Error('Discovered asset extension changed during extraction');
    }

    const handle = await open(candidate, 'r');
    let digest;
    let finalInfo;
    try {
      const openedInfo = await handle.stat({ bigint: true });
      if (!sameFileIdentity(beforeOpen, openedInfo)) {
        throw new Error('Asset changed between path inspection and file open');
      }

      const hash = createHash('sha256');
      const chunk = Buffer.allocUnsafe(HASH_CHUNK_BYTES);
      let position = 0;
      while (true) {
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, position);
        if (bytesRead === 0) break;
        position += bytesRead;
        if (position > MAX_HASHED_ASSET_BYTES) {
          throw new Error('Asset exceeded the 1 GiB metadata hashing limit while being read');
        }
        hash.update(chunk.subarray(0, bytesRead));
      }

      finalInfo = await handle.stat({ bigint: true });
      if (!sameFileIdentity(openedInfo, finalInfo) || BigInt(position) !== finalInfo.size) {
        throw new Error('Asset changed while its content hash was being calculated');
      }
      digest = hash.digest('hex');
    } finally {
      await handle.close();
    }

    return {
      relativePath: discoveredFile.path.split(/[\\/]/).join('/'),
      assetType: discoveredFile.category,
      metadata: {
        source: 'project-discovery',
        category: discoveredFile.category,
        extension,
        mimeType: MIME_TYPES.get(extension) || 'application/octet-stream',
        sizeBytes: Number(finalInfo.size),
        modifiedAt: new Date(Number(finalInfo.mtimeNs / 1000000n)).toISOString(),
        integrity: {
          algorithm: 'sha256',
          digest,
          verifiedDuringRead: true,
        },
      },
    };
  }
}
