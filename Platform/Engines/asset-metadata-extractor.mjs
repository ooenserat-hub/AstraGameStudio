import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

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

export class AssetMetadataExtractor {
  async extract(projectDirectory, discoveredFile) {
    if (!discoveredFile || typeof discoveredFile.path !== 'string' || path.isAbsolute(discoveredFile.path)) {
      throw new Error('A safe project-relative asset path is required');
    }
    const root = await realpath(projectDirectory);
    const candidate = path.resolve(root, discoveredFile.path);
    if (!isInside(root, candidate)) throw new Error('Asset path escapes project directory');
    const info = await lstat(candidate);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Asset must be a regular non-symbolic-link file');
    const extension = path.extname(candidate).toLowerCase();
    if (extension !== discoveredFile.extension) throw new Error('Discovered asset extension changed during extraction');
    return {
      relativePath: discoveredFile.path.split(path.sep).join('/'),
      assetType: discoveredFile.category,
      metadata: {
        source: 'project-discovery',
        category: discoveredFile.category,
        extension,
        mimeType: MIME_TYPES.get(extension) || 'application/octet-stream',
        sizeBytes: info.size,
        modifiedAt: info.mtime.toISOString(),
      },
    };
  }
}
