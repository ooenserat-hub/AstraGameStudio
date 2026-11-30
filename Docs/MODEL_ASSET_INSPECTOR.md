# 3D Model Asset Inspector

## Purpose
Inspect model metadata and provide bounded interactive geometry previews. Inspection is read-only; source assets are never modified or executed.

## Supported formats
- Wavefront OBJ (.obj): vertices, faces, normals, texture coordinates, groups/objects, polygon triangulation estimate and decoded geometry preview.
- glTF JSON (.gltf) and GLB binary (.glb), version 2: metadata plus preview for one embedded buffer. GLTF accepts a base64 application/octet-stream data URI; GLB uses its BIN chunk.
- STL (.stl): ASCII and binary triangle decoding, normalized positions, indices and bounds; interactive preview supported.

## API
- `POST /api/v1/discovery/inspect-model`
- `POST /api/v1/discovery/preview-geometry`

Both accept `{ "projectId": "...", "relativePath": "Models/asset.glb" }`. The project must be registered and its resolved directory must remain inside the configured workspace.

The preview endpoint returns normalized vertex positions, triangle indices, counts and original-coordinate bounds. The browser Canvas 2D viewer supports pointer-drag rotation and wheel zoom.

## Geometry decoder scope
- glTF POSITION accessors: FLOAT VEC3 only.
- glTF index accessors: unsigned BYTE, SHORT or INT SCALAR.
- Buffer-view byte offsets, accessor offsets and byte strides are validated against declared buffer-view boundaries.
- Only TRIANGLES primitive mode is supported.
- One embedded buffer is supported; external .gltf buffers, sparse accessors, multiple buffers and external resource loading are rejected.
- The selected glTF scene is traversed; node TRS (translation, quaternion rotation, scale) and 4x4 matrix transforms are composed parent-to-child and applied to each mesh instance.
- Reused meshes are emitted per node instance. Invalid node references, cyclic hierarchies, invalid transforms and scene traversal over 10,000 node visits are rejected.
- Skins, morph targets, materials, textures, normals and UV mapping are not applied.
- STL facets are decoded as independent triangle vertices; STL normals are not used for shading yet.
- OBJ polygons are fan-triangulated; this can be incorrect for concave polygons.

## Safety limits
- Maximum inspected model file: 64 MiB.
- OBJ preview text limit: 20 MiB.
- STL preview is capped at 30,000 triangles.
- Maximum preview: 20,000 vertices and 30,000 triangles.
- Symbolic links, non-regular files and project path escapes are rejected.
- Geometry payload is parsed and bounded; arbitrary model file bytes are not sent to the browser.
- Unreal .uasset parsing is not implemented.
