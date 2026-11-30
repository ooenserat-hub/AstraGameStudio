import test from 'node:test';
import assert from 'node:assert/strict';
import { circleIntersectsObject } from '../Games/SceneRuntime/collision-geometry.mjs';

test('circle player collides with rectangle corners by true radius, not expanded AABB', () => {
  const wall = { type: 'rect', x: 0, y: 0, width: 20, height: 20 };
  assert.equal(circleIntersectsObject(23, 23, 4, wall), false);
  assert.equal(circleIntersectsObject(22, 22, 4, wall), true);
});

test('circle player collides with ellipse boundary and interior', () => {
  const ellipse = { type: 'circle', x: 10, y: 10, width: 40, height: 20 };
  assert.equal(circleIntersectsObject(30, 20, 1, ellipse), true);
  assert.equal(circleIntersectsObject(30, 9, 1, ellipse), true);
  assert.equal(circleIntersectsObject(30, 8, 1, ellipse), false);
});

test('circle player collides with triangle interior and edge, but not distant AABB corners', () => {
  const triangle = { type: 'triangle', x: 0, y: 0, width: 40, height: 40 };
  assert.equal(circleIntersectsObject(20, 20, 1, triangle), true);
  assert.equal(circleIntersectsObject(0, 40, 2, triangle), true);
  assert.equal(circleIntersectsObject(1, 1, 2, triangle), false);
});

test('collision geometry rejects invalid or negative dimensions', () => {
  assert.throws(() => circleIntersectsObject(0, 0, -1, { type: 'rect', x: 0, y: 0, width: 1, height: 1 }), TypeError);
  assert.throws(() => circleIntersectsObject(0, 0, 1, { type: 'rect', x: 0, y: 0, width: -1, height: 1 }), TypeError);
  assert.throws(() => circleIntersectsObject(Number.NaN, 0, 1, { type: 'rect', x: 0, y: 0, width: 1, height: 1 }), TypeError);
});
