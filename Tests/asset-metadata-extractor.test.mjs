import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { AssetMetadataExtractor } from '../Platform/Engines/asset-metadata-extractor.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-metadata-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('extracts a stable SHA-256 content identity and deterministic metadata', async t => {
  const root = await fixture(t);
  await mkdir(path.join(root, 'Assets'));
  const bytes = Buffer.from('hello asset pipeline\n');
  await writeFile(path.join(root, 'Assets', 'sprite.png'), bytes);
  const record = await new AssetMetadataExtractor().extract(root, {
    path: 'Assets/sprite.png', extension: '.png', category: 'texture'
  });
  assert.equal(record.relativePath, 'Assets/sprite.png');
  assert.equal(record.metadata.sizeBytes, bytes.length);
  assert.deepEqual(record.metadata.integrity, {
    algorithm: 'sha256',
    digest: createHash('sha256').update(bytes).digest('hex'),
    verifiedDuringRead: true
  });
  const again = await new AssetMetadataExtractor().extract(root, {
    path: 'Assets/sprite.png', extension: '.png', category: 'texture'
  });
  assert.deepEqual(again.metadata.integrity, record.metadata.integrity);
});

test('rejects traversal, absolute paths, dot segments and malformed discovery metadata', async t => {
  const root = await fixture(t);
  await writeFile(path.join(root, 'inside.txt'), 'inside');
  const extractor = new AssetMetadataExtractor();
  for (const relativePath of ['../outside.txt', 'inside/../inside.txt', './inside.txt', 'C:/outside.txt', '/outside.txt', '']) {
    await assert.rejects(() => extractor.extract(root, {
      path: relativePath, extension: '.txt', category: 'document'
    }), /safe project-relative/);
  }
  await assert.rejects(() => extractor.extract(root, {
    path: 'inside.txt', extension: '.txt', category: ''
  }), /metadata is incomplete/);
});

test('rejects a symlinked directory junction before reading an outside asset', async t => {
  const root = await fixture(t);
  const outside = await mkdtemp(path.join(os.tmpdir(), 'astra-asset-outside-'));
  await writeFile(path.join(outside, 'sprite.png'), 'outside');
  try {
    const linkPath = path.join(root, 'LinkedAssets');
    try {
      await symlink(outside, linkPath, 'junction');
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error?.code)) {
        t.skip('This Windows environment does not permit creating directory junctions');
        return;
      }
      throw error;
    }
    await assert.rejects(() => new AssetMetadataExtractor().extract(root, {
      path: 'LinkedAssets/sprite.png', extension: '.png', category: 'texture'
    }), /symbolic link or junction/);
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

test('rejects discovered extension drift rather than hashing the wrong asset type', async t => {
  const root = await fixture(t);
  await writeFile(path.join(root, 'asset.png'), 'not really png');
  await assert.rejects(() => new AssetMetadataExtractor().extract(root, {
    path: 'asset.png', extension: '.jpg', category: 'texture'
  }), /extension changed/);
});
