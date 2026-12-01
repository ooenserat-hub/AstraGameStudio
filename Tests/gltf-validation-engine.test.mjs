import test from 'node:test';
import assert from 'node:assert/strict';
import { GltfValidationEngine } from '../Platform/Engines/gltf-validation-engine.mjs';

test('Khronos validator accepts a minimal valid glTF 2.0 asset', async () => {
  const engine = new GltfValidationEngine();
  const result = await engine.validate({
    bytes: Buffer.from(JSON.stringify({ asset: { version: '2.0' } })),
    uri: 'minimal.gltf',
    format: 'gltf',
  });
  assert.equal(result.passed, true);
  assert.equal(result.issues.errors, 0);
  assert.equal(result.validator.license, 'Apache-2.0');
  assert.ok(result.validator.version);
});

test('Khronos validator reports specification errors with JSON pointers', async () => {
  const engine = new GltfValidationEngine();
  const result = await engine.validate({
    bytes: Buffer.from(JSON.stringify({ asset: { version: '1.0' } })),
    uri: 'invalid.gltf',
    format: 'gltf',
  });
  assert.equal(result.passed, false);
  assert.ok(result.issues.errors > 0);
  assert.ok(result.messages.some(item => item.code === 'UNKNOWN_ASSET_MAJOR_VERSION' && item.pointer === '/asset/version'));
});

test('Khronos validator rejects unsupported input formats before execution', async () => {
  const engine = new GltfValidationEngine();
  await assert.rejects(() => engine.validate({ bytes: Buffer.from('x'), uri: 'x.obj', format: 'obj' }), /format/);
});
