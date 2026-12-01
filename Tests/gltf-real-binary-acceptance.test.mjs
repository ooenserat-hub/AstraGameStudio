import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GltfValidationEngine } from '../Platform/Engines/gltf-validation-engine.mjs';
import { ModelAssetInspector } from '../Platform/Engines/model-asset-inspector.mjs';

function createTriangleGlb() {
  const binary = Buffer.alloc(44);
  const positions = [
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
  ];
  positions.forEach((value, index) => binary.writeFloatLE(value, index * 4));
  binary.writeUInt16LE(0, 36);
  binary.writeUInt16LE(1, 38);
  binary.writeUInt16LE(2, 40);

  const document = {
    asset: { version: '2.0', generator: 'AstraGameStudio acceptance fixture' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: 42 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0, componentType: 5126, count: 3, type: 'VEC3',
        min: [0, 0, 0], max: [1, 1, 0],
      },
      {
        bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR',
        min: [0], max: [2],
      },
    ],
  };

  const json = Buffer.from(JSON.stringify(document), 'utf8');
  const jsonLength = Math.ceil(json.length / 4) * 4;
  const jsonChunk = Buffer.alloc(jsonLength, 0x20);
  json.copy(jsonChunk);
  const binaryLength = Math.ceil(binary.length / 4) * 4;
  const binaryChunk = Buffer.alloc(binaryLength);
  binary.copy(binaryChunk);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binaryChunk.length;
  const glb = Buffer.alloc(totalLength);
  glb.write('glTF', 0, 4, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLength, 8);
  let offset = 12;
  glb.writeUInt32LE(jsonChunk.length, offset);
  glb.writeUInt32LE(0x4E4F534A, offset + 4);
  jsonChunk.copy(glb, offset + 8);
  offset += 8 + jsonChunk.length;
  glb.writeUInt32LE(binaryChunk.length, offset);
  glb.writeUInt32LE(0x004E4942, offset + 4);
  binaryChunk.copy(glb, offset + 8);
  return glb;
}

test('Khronos validates a real binary GLB containing triangle geometry', async () => {
  const engine = new GltfValidationEngine();
  const result = await engine.validate({
    bytes: createTriangleGlb(),
    uri: 'Fixtures/triangle.glb',
    format: 'glb',
  });

  assert.equal(result.passed, true, JSON.stringify(result.messages));
  assert.equal(result.issues.errors, 0);
  assert.equal(result.validator.id, 'khronos-gltf-validator');
});

test('project model inspection validates a real GLB from disk through the Khronos engine', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-glb-acceptance-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'triangle.glb'), createTriangleGlb());

  const inspector = new ModelAssetInspector();
  const result = await inspector.validateGltf(root, 'triangle.glb');

  assert.equal(result.passed, true, JSON.stringify(result.messages));
  assert.equal(result.issues.errors, 0);
  assert.equal(result.resourcesValidated, 0);
  assert.equal(result.path, 'triangle.glb');
});
