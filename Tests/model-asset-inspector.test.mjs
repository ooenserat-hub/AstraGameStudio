import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ModelAssetInspector } from '../Platform/Engines/model-asset-inspector.mjs';

test('inspects OBJ structure and estimates triangulated faces', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-model-inspect-'));
  try {
    await mkdir(path.join(root,'Models'));
    await writeFile(path.join(root,'Models','triangle.obj'), 'o Triangle\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvn 0 0 1\nf 1/1/1 2/1/1 3/1/1 4/1/1\n');
    const inspector=new ModelAssetInspector();
    const result=await inspector.inspect(root,'Models/triangle.obj');
    assert.equal(result.format,'Wavefront OBJ');
    assert.equal(result.vertexCount,4);
    assert.equal(result.faceCount,1);
    assert.equal(result.triangleEstimate,2);
    assert.equal(result.groupOrObjectCount,1);
    await assert.rejects(()=>inspector.inspect(root,'../outside.obj'),/safe|escapes/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('rejects malformed binary GLB and unsupported model extensions', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-model-invalid-'));
  try {
    await writeFile(path.join(root,'broken.glb'),Buffer.from('not a glb'));
    await writeFile(path.join(root,'unknown.fbx'),'content');
    const inspector=new ModelAssetInspector();
    await assert.rejects(()=>inspector.inspect(root,'broken.glb'),/GLB/);
    await assert.rejects(()=>inspector.inspect(root,'unknown.fbx'),/Unsupported/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('decodes bounded OBJ triangle geometry and computes bounds', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-obj-preview-'));
  try {
    await writeFile(path.join(root,'quad.obj'),'v -1 0 0\nv 1 0 0\nv 1 2 0\nv -1 2 0\nf 1 2 3 4\n');
    const result=await new ModelAssetInspector().previewObj(root,'quad.obj');
    assert.equal(result.vertexCount,4);
    assert.equal(result.triangleCount,2);
    assert.equal(result.indices.length,6);
    assert.deepEqual(result.bounds.min,[-1,0,0]);
    assert.deepEqual(result.bounds.max,[1,2,0]);
    assert.ok(result.positions.every(vertex=>vertex.every(Number.isFinite)));
    await assert.rejects(()=>new ModelAssetInspector().previewObj(root,'../escape.obj'),/safe|escapes/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('decodes embedded GLB position and index accessors into bounded geometry', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-glb-preview-'));
  try {
    const binary=Buffer.alloc(44);
    const coords=[-1,0,0,1,0,0,0,2,0];
    coords.forEach((value,index)=>binary.writeFloatLE(value,index*4));
    [0,1,2].forEach((value,index)=>binary.writeUInt16LE(value,36+index*2));
    const document={asset:{version:'2.0'},buffers:[{byteLength:42}],bufferViews:[
      {buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:6}],
      accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5123,count:3,type:'SCALAR'}],
      meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}]};
    const json=Buffer.from(JSON.stringify(document));
    const jsonLength=Math.ceil(json.length/4)*4,jsonChunk=Buffer.alloc(jsonLength,0x20);json.copy(jsonChunk);
    const binChunk=Buffer.alloc(44);binary.copy(binChunk);
    const total=12+8+jsonChunk.length+8+binChunk.length;
    const glb=Buffer.alloc(total);glb.write('glTF',0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(total,8);
    glb.writeUInt32LE(jsonChunk.length,12);glb.writeUInt32LE(0x4E4F534A,16);jsonChunk.copy(glb,20);
    const binHeader=20+jsonChunk.length;glb.writeUInt32LE(binChunk.length,binHeader);glb.writeUInt32LE(0x004E4942,binHeader+4);binChunk.copy(glb,binHeader+8);
    await writeFile(path.join(root,'triangle.glb'),glb);
    const preview=await new ModelAssetInspector().previewGltf(root,'triangle.glb');
    assert.equal(preview.format,'GLB 2.0');
    assert.equal(preview.vertexCount,3);
    assert.equal(preview.triangleCount,1);
    assert.deepEqual(preview.bounds.min,[-1,0,0]);
    assert.deepEqual(preview.bounds.max,[1,2,0]);
    assert.deepEqual(preview.indices,[0,1,2]);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('decodes a self-contained glTF base64 buffer', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-gltf-preview-'));
  try {
    const binary=Buffer.alloc(42);
    [-2,0,0,2,0,0,0,1,0].forEach((value,index)=>binary.writeFloatLE(value,index*4));
    [0,1,2].forEach((value,index)=>binary.writeUInt16LE(value,36+index*2));
    const document={asset:{version:'2.0'},buffers:[{byteLength:42,uri:'data:application/octet-stream;base64,'+binary.toString('base64')}],
      bufferViews:[{buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:6}],
      accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5123,count:3,type:'SCALAR'}],
      meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}]};
    await writeFile(path.join(root,'triangle.gltf'),JSON.stringify(document));
    const preview=await new ModelAssetInspector().previewGltf(root,'triangle.gltf');
    assert.equal(preview.format,'glTF 2.0');
    assert.equal(preview.vertexCount,3);
    assert.equal(preview.triangleCount,1);
    assert.deepEqual(preview.bounds.min,[-2,0,0]);
    await assert.rejects(()=>new ModelAssetInspector().previewGltf(root,'missing.gltf'));
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('decodes ASCII and binary STL triangle geometry with bounds', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-stl-preview-'));
  try {
    const ascii='solid tri\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 2 0 0\n   vertex 0 3 0\n  endloop\n endfacet\nendsolid tri\n';
    await writeFile(path.join(root,'tri-ascii.stl'),ascii);
    const asciiPreview=await new ModelAssetInspector().previewStl(root,'tri-ascii.stl');
    assert.equal(asciiPreview.format,'STL ASCII');
    assert.equal(asciiPreview.triangleCount,1);
    assert.deepEqual(asciiPreview.bounds.max,[2,3,0]);
    const binary=Buffer.alloc(134);binary.writeUInt32LE(1,80);
    const coords=[0,0,0,1,0,0,0,1,0];
    coords.forEach((value,index)=>binary.writeFloatLE(value,96+index*4));
    await writeFile(path.join(root,'tri-binary.stl'),binary);
    const binaryPreview=await new ModelAssetInspector().previewStl(root,'tri-binary.stl');
    assert.equal(binaryPreview.format,'STL binary');
    assert.equal(binaryPreview.vertexCount,3);
    assert.equal(binaryPreview.triangleCount,1);
    assert.deepEqual(binaryPreview.indices,[0,1,2]);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('applies glTF scene node TRS and parent-child transforms', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-gltf-node-trs-'));
  try {
    const binary=Buffer.alloc(36);
    [0,0,0,1,0,0,0,1,0].forEach((v,i)=>binary.writeFloatLE(v,i*4));
    const document={asset:{version:'2.0'},buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+binary.toString('base64')}],
      bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
      meshes:[{primitives:[{attributes:{POSITION:0}}]}],
      nodes:[{translation:[2,0,0],children:[1]},{translation:[3,0,0],mesh:0}],
      scenes:[{nodes:[0]}],scene:0};
    await writeFile(path.join(root,'scene.gltf'),JSON.stringify(document));
    const preview=await new ModelAssetInspector().previewGltf(root,'scene.gltf');
    assert.deepEqual(preview.bounds.min,[5,0,0]);
    assert.deepEqual(preview.bounds.max,[6,1,0]);
    assert.equal(preview.triangleCount,1);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('applies glTF node matrix and previews instanced meshes separately', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-gltf-node-matrix-'));
  try {
    const binary=Buffer.alloc(36);
    [0,0,0,1,0,0,0,1,0].forEach((v,i)=>binary.writeFloatLE(v,i*4));
    const document={asset:{version:'2.0'},buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+binary.toString('base64')}],
      bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
      meshes:[{primitives:[{attributes:{POSITION:0}}]}],
      nodes:[{mesh:0,matrix:[1,0,0,0,0,1,0,0,0,0,1,0,4,0,0,1]},{mesh:0,translation:[8,0,0]}],
      scenes:[{nodes:[0,1]}],scene:0};
    await writeFile(path.join(root,'instances.gltf'),JSON.stringify(document));
    const preview=await new ModelAssetInspector().previewGltf(root,'instances.gltf');
    assert.equal(preview.vertexCount,6);
    assert.equal(preview.triangleCount,2);
    assert.deepEqual(preview.bounds.min,[4,0,0]);
    assert.deepEqual(preview.bounds.max,[9,1,0]);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('rejects cyclic glTF scene-node hierarchies', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-gltf-node-cycle-'));
  try {
    const binary=Buffer.alloc(36);
    [0,0,0,1,0,0,0,1,0].forEach((v,i)=>binary.writeFloatLE(v,i*4));
    const document={asset:{version:'2.0'},buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+binary.toString('base64')}],
      bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
      meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0,children:[1]},{children:[0]}],
      scenes:[{nodes:[0]}],scene:0};
    await writeFile(path.join(root,'cycle.gltf'),JSON.stringify(document));
    await assert.rejects(()=>new ModelAssetInspector().previewGltf(root,'cycle.gltf'),/cycle/);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('Khronos validation resolves external glTF resources only inside the project root', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-gltf-resource-boundary-'));
  const outsideName=path.basename(root)+'-outside.bin';
  const outsidePath=path.join(path.dirname(root),outsideName);
  try {
    await mkdir(path.join(root,'Assets'),{recursive:true});
    await writeFile(outsidePath,Buffer.alloc(4));
    const document={asset:{version:'2.0'},buffers:[{byteLength:4,uri:'../../'+outsideName}]};
    await writeFile(path.join(root,'Assets','escape.gltf'),JSON.stringify(document));
    const inspector=new ModelAssetInspector();
    await assert.rejects(()=>inspector.validateGltf(root,'Assets/escape.gltf'),/escapes the project directory/);
    await writeFile(path.join(root,'Assets','inside.bin'),Buffer.alloc(4));
    document.buffers[0].uri='inside.bin';
    await writeFile(path.join(root,'Assets','inside.gltf'),JSON.stringify(document));
    const result=await inspector.validateGltf(root,'Assets/inside.gltf');
    assert.equal(result.resourcesValidated,1);
    assert.equal(result.externalResourceBytes,4);
  } finally {
    await rm(root,{recursive:true,force:true});
    await rm(outsidePath,{force:true});
  }
});
