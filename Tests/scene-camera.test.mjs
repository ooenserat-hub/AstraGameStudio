import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera, worldToScreen, screenToWorld, zoomAt, panBy } from '../Games/SceneRuntime/scene-camera.mjs';

test('world and screen coordinates round-trip with camera offset and zoom', () => {
  const camera = createCamera({ zoom: 2, x: 40, y: -10 });
  const world = { x: 125, y: 80 };
  const screen = worldToScreen(world, camera);
  assert.deepEqual(screen, { x: 290, y: 150 });
  assert.deepEqual(screenToWorld(screen, camera), world);
});

test('zoomAt keeps the world point under the cursor stationary', () => {
  const camera = createCamera({ zoom: 1, x: 0, y: 0 });
  const cursor = { x: 300, y: 200 };
  const next = zoomAt(camera, cursor, 2);
  assert.deepEqual(worldToScreen(screenToWorld(cursor, camera), next), cursor);
  assert.equal(next.zoom, 2);
});

test('camera zoom is clamped and pan offsets are additive', () => {
  assert.equal(createCamera({ zoom: 100 }).zoom, 4);
  assert.equal(createCamera({ zoom: 0.001 }).zoom, 0.25);
  assert.deepEqual(panBy(createCamera({ x: 5, y: 8 }), -2, 7), { zoom: 1, x: 3, y: 15 });
});

test('camera rejects invalid values', () => {
  assert.throws(() => createCamera({ zoom: Number.NaN }), TypeError);
  assert.throws(() => zoomAt(createCamera(), { x: 0, y: 0 }, 0), TypeError);
  assert.throws(() => panBy(createCamera(), Infinity, 0), TypeError);
});
