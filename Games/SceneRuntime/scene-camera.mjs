export function createCamera({ zoom = 1, x = 0, y = 0 } = {}) {
  if (!Number.isFinite(zoom) || zoom <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new TypeError('Camera values must be finite and zoom must be positive');
  }
  return { zoom: Math.min(4, Math.max(0.25, zoom)), x, y };
}

export function worldToScreen(point, camera) {
  return { x: point.x * camera.zoom + camera.x, y: point.y * camera.zoom + camera.y };
}

export function screenToWorld(point, camera) {
  return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom };
}

export function zoomAt(camera, screenPoint, factor) {
  if (!Number.isFinite(factor) || factor <= 0) throw new TypeError('Zoom factor must be positive');
  const before = screenToWorld(screenPoint, camera);
  const zoom = Math.min(4, Math.max(0.25, camera.zoom * factor));
  return {
    zoom,
    x: screenPoint.x - before.x * zoom,
    y: screenPoint.y - before.y * zoom,
  };
}

export function panBy(camera, dx, dy) {
  if (![dx, dy].every(Number.isFinite)) throw new TypeError('Pan delta must be finite');
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}
