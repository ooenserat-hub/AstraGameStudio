const EPSILON = 1e-9;

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const cross = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
  const d1 = cross(px, py, ax, ay, bx, by);
  const d2 = cross(px, py, bx, by, cx, cy);
  const d3 = cross(px, py, cx, cy, ax, ay);
  const hasNegative = d1 < -EPSILON || d2 < -EPSILON || d3 < -EPSILON;
  const hasPositive = d1 > EPSILON || d2 > EPSILON || d3 > EPSILON;
  return !(hasNegative && hasPositive);
}

function pointSegmentDistanceSquared(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  const x = ax + t * dx, y = ay + t * dy;
  return (px - x) ** 2 + (py - y) ** 2;
}

function circleIntersectsEllipse(x, y, radius, object) {
  const rx = object.width / 2, ry = object.height / 2;
  const cx = object.x + rx, cy = object.y + ry;
  if (rx <= 0 || ry <= 0) return false;
  const px = Math.abs(x - cx), py = Math.abs(y - cy);
  if ((px / rx) ** 2 + (py / ry) ** 2 <= 1) return true;
  // Closest-point search on the ellipse boundary; bounded iterations avoid untrusted input cost.
  let low = 0, high = Math.PI / 2;
  const qx = px, qy = py;
  for (let i = 0; i < 48; i += 1) {
    const a = (2 * low + high) / 3, b = (low + 2 * high) / 3;
    const da = (rx * Math.cos(a) - qx) ** 2 + (ry * Math.sin(a) - qy) ** 2;
    const db = (rx * Math.cos(b) - qx) ** 2 + (ry * Math.sin(b) - qy) ** 2;
    if (da <= db) high = b; else low = a;
  }
  const angle = (low + high) / 2;
  const distanceSquared = (rx * Math.cos(angle) - qx) ** 2 + (ry * Math.sin(angle) - qy) ** 2;
  return distanceSquared <= radius * radius + EPSILON;
}

function circleIntersectsTriangle(x, y, radius, object) {
  const ax = object.x + object.width / 2, ay = object.y;
  const bx = object.x + object.width, by = object.y + object.height;
  const cx = object.x, cy = object.y + object.height;
  if (pointInTriangle(x, y, ax, ay, bx, by, cx, cy)) return true;
  const r2 = radius * radius + EPSILON;
  return pointSegmentDistanceSquared(x, y, ax, ay, bx, by) <= r2 ||
    pointSegmentDistanceSquared(x, y, bx, by, cx, cy) <= r2 ||
    pointSegmentDistanceSquared(x, y, cx, cy, ax, ay) <= r2;
}

export function circleIntersectsObject(x, y, radius, object) {
  if (![x, y, radius, object?.x, object?.y, object?.width, object?.height].every(Number.isFinite) || radius < 0 || object.width < 0 || object.height < 0) {
    throw new TypeError('Collision geometry must contain finite, non-negative dimensions');
  }
  if (object.type === 'circle') return circleIntersectsEllipse(x, y, radius, object);
  if (object.type === 'triangle') return circleIntersectsTriangle(x, y, radius, object);
  const nearestX = Math.max(object.x, Math.min(x, object.x + object.width));
  const nearestY = Math.max(object.y, Math.min(y, object.y + object.height));
  return (x - nearestX) ** 2 + (y - nearestY) ** 2 <= radius * radius + EPSILON;
}
